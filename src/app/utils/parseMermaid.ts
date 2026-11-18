// Mermaid flowchart parser for merman.
// Goal: never silently drop content. Anything we don't model is kept as a
// passthrough line (and reported in `unknown` if it isn't a plain comment).

export interface ClassDef {
  name: string;
  rawStyles: string;
}

export type NodeShape =
  | 'rect' | 'round' | 'stadium' | 'subroutine' | 'cylinder' | 'circle'
  | 'doublecircle' | 'diamond' | 'hexagon' | 'asymmetric'
  | 'parallelogram' | 'parallelogram_alt' | 'trapezoid' | 'trapezoid_alt';

export interface FlowNode {
  id: string;
  label: string;
  classNames: string[];
  parentId?: string;
  shape?: NodeShape;
}

export interface FlowSubgraph {
  id: string;
  label: string;
  direction?: string;
  classNames: string[];
  parentId?: string;
}

export type LineStyle = 'solid' | 'dotted' | 'thick';

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  lineStyle: LineStyle;
  arrowStart: boolean;
  arrowEnd: boolean;
  sourceHandle?: string;
  targetHandle?: string;
}

export interface DiagramLayout {
  /** node/subgraph id -> [x, y] (relative to parent subgraph, React Flow coords) */
  n?: Record<string, [number, number]>;
  /** subgraph id -> [width, height] */
  s?: Record<string, [number, number]>;
  /** edge index -> [sourceHandle, targetHandle] */
  e?: Record<string, [string, string]>;
}

export interface UnknownLine {
  line: number;
  text: string;
}

export interface ParsedDiagram {
  direction: string;
  nodes: FlowNode[];
  subgraphs: FlowSubgraph[];
  edges: FlowEdge[];
  classDefs: ClassDef[];
  /** `style id css` statements */
  styles?: { id: string; raw: string }[];
  title?: string;
  /** className -> legend label (from `%% legend:` comment) */
  legend?: Record<string, string>;
  layout?: DiagramLayout;
  /** lines kept verbatim (comments, linkStyle, click, unparsed statements) */
  passthrough?: string[];
  /** statements we could not parse (subset of passthrough) */
  unknown?: UnknownLine[];
}

// ─── Shapes ──────────────────────────────────────────────────────────────────

// Order matters: longest openers first.
export const SHAPES: { open: string; close: string; shape: NodeShape }[] = [
  { open: '(((', close: ')))', shape: 'doublecircle' },
  { open: '((', close: '))', shape: 'circle' },
  { open: '([', close: '])', shape: 'stadium' },
  { open: '[(', close: ')]', shape: 'cylinder' },
  { open: '[[', close: ']]', shape: 'subroutine' },
  { open: '{{', close: '}}', shape: 'hexagon' },
  { open: '[/', close: '/]', shape: 'parallelogram' },
  { open: '[\\', close: '\\]', shape: 'parallelogram_alt' },
  { open: '[/', close: '\\]', shape: 'trapezoid' },
  { open: '[\\', close: '/]', shape: 'trapezoid_alt' },
  { open: '[', close: ']', shape: 'rect' },
  { open: '(', close: ')', shape: 'round' },
  { open: '{', close: '}', shape: 'diamond' },
  { open: '>', close: ']', shape: 'asymmetric' },
];

export function shapeDelims(shape: NodeShape = 'rect'): [string, string] {
  const s = SHAPES.find(x => x.shape === shape) ?? SHAPES.find(x => x.shape === 'rect')!;
  return [s.open, s.close];
}

// ─── Low-level scanner ───────────────────────────────────────────────────────

const ID_RE = /[\p{L}\p{N}_](?:[\p{L}\p{N}_]|-(?=[\p{L}\p{N}_]))*/uy;

interface NodeRef { id: string; label?: string; shape?: NodeShape; cls?: string }

function skipWs(s: string, i: number): number {
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  return i;
}

function decodeLabel(raw: string): string {
  return raw.replace(/#quot;/g, '"').replace(/#59;/g, ';');
}

function parseNodeRef(s: string, i: number): { ref: NodeRef; end: number } | null {
  i = skipWs(s, i);
  ID_RE.lastIndex = i;
  const m = ID_RE.exec(s);
  if (!m) return null;
  const ref: NodeRef = { id: m[0] };
  let j = i + m[0].length;

  // Shape + label (no whitespace allowed between id and opener, like Mermaid)
  for (const sh of SHAPES) {
    if (!s.startsWith(sh.open, j)) continue;
    // `>` is only an opener for asymmetric when followed by a label then ']'
    let k = j + sh.open.length;
    let label: string | null = null;
    if (s[k] === '"') {
      const q = s.indexOf('"', k + 1);
      if (q === -1) continue;
      if (!s.startsWith(sh.close, q + 1)) continue;
      label = s.slice(k + 1, q);
      k = q + 1 + sh.close.length;
    } else {
      const c = s.indexOf(sh.close, k);
      if (c === -1) continue;
      label = s.slice(k, c);
      // reject if label swallowed another opener of the same family (bad match)
      k = c + sh.close.length;
    }
    ref.label = decodeLabel(label.trim());
    ref.shape = sh.shape;
    j = k;
    break;
  }

  if (s.startsWith(':::', j)) {
    const cm = /^:::([\w-]+)/.exec(s.slice(j));
    if (cm) { ref.cls = cm[1]; j += cm[0].length; }
  }
  return { ref, end: j };
}

function parseGroup(s: string, i: number): { refs: NodeRef[]; end: number } | null {
  const first = parseNodeRef(s, i);
  if (!first) return null;
  const refs = [first.ref];
  let j = first.end;
  for (;;) {
    const k = skipWs(s, j);
    if (s[k] !== '&') break;
    const nxt = parseNodeRef(s, k + 1);
    if (!nxt) return null;
    refs.push(nxt.ref);
    j = nxt.end;
  }
  return { refs, end: j };
}

interface LinkTok { lineStyle: LineStyle; arrowStart: boolean; arrowEnd: boolean; label?: string }

const TEXT_LINK_RE = /(<?)(--|==|-\.)\s+(.+?)\s+(-->|---|==>|===|\.->|\.-)/y;
const PLAIN_LINK_RE = /(<?)(-\.+-|-{2,}|={2,})(>?)/y;

function classify(body: string, start: string, end: string, closer?: string): LinkTok {
  const src = body + (closer ?? '');
  const lineStyle: LineStyle = src.includes('.') ? 'dotted' : src.startsWith('=') ? 'thick' : 'solid';
  return { lineStyle, arrowStart: start === '<', arrowEnd: end === '>' };
}

function parseLink(s: string, i: number): { link: LinkTok; end: number } | null {
  i = skipWs(s, i);
  let link: LinkTok | null = null;
  let j = i;

  TEXT_LINK_RE.lastIndex = i;
  let m = TEXT_LINK_RE.exec(s);
  if (m) {
    const closer = m[4];
    link = classify(m[2], m[1], closer.endsWith('>') ? '>' : '', closer);
    link.label = decodeLabel(m[3].trim().replace(/^"(.*)"$/, '$1'));
    j = i + m[0].length;
  } else {
    PLAIN_LINK_RE.lastIndex = i;
    m = PLAIN_LINK_RE.exec(s);
    if (!m) return null;
    // a lone "--" with no arrow is not a link
    if (m[2] === '--' && !m[3] && !m[1]) return null;
    if (m[2] === '==' && !m[3] && !m[1]) return null;
    link = classify(m[2], m[1], m[3]);
    j = i + m[0].length;
  }

  // -->|label|
  const k = skipWs(s, j);
  if (s[k] === '|') {
    const c = s.indexOf('|', k + 1);
    if (c === -1) return null;
    link.label = decodeLabel(s.slice(k + 1, c).trim().replace(/^"(.*)"$/, '$1'));
    j = c + 1;
  }
  return { link, end: j };
}

/** Split a line into statements on `;` that are outside quotes / brackets. */
function splitStatements(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  let depth = 0;
  let inPipe = false;
  for (const ch of line) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ) {
      if (ch === '|' ) inPipe = !inPipe;
      else if (!inPipe && '[({'.includes(ch)) depth++;
      else if (!inPipe && '])}'.includes(ch)) depth = Math.max(0, depth - 1);
      else if (ch === ';' && depth === 0 && !inPipe) { out.push(cur); cur = ''; continue; }
    }
    cur += ch;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

// ─── Main parser ─────────────────────────────────────────────────────────────

export function parseMermaid(text: string): ParsedDiagram {
  const result: ParsedDiagram = {
    direction: 'LR',
    nodes: [],
    subgraphs: [],
    edges: [],
    classDefs: [],
    styles: [],
    passthrough: [],
    unknown: [],
  };

  let lines = text.replace(/\r\n?/g, '\n').split('\n');
  let lineOffset = 0;

  // YAML front matter: ---\ntitle: X\n---
  const firstReal = lines.findIndex(l => l.trim() !== '');
  if (firstReal !== -1 && lines[firstReal].trim() === '---') {
    const close = lines.findIndex((l, idx) => idx > firstReal && l.trim() === '---');
    if (close !== -1) {
      for (const fm of lines.slice(firstReal + 1, close)) {
        const tm = /^\s*title:\s*(.*)$/.exec(fm);
        if (tm) result.title = tm[1].trim().replace(/^["'](.*)["']$/, '$1');
      }
      lineOffset = close + 1;
      lines = lines.slice(close + 1);
    }
  }

  const subgraphStack: string[] = [];
  const nodeById = new Map<string, FlowNode>();
  const subById = new Map<string, FlowSubgraph>();
  let ei = 0;
  let sawHeader = false;

  const addClass = (id: string, cls: string) => {
    const t = nodeById.get(id) ?? subById.get(id);
    if (t && !t.classNames.includes(cls)) t.classNames.push(cls);
  };

  const touchNode = (ref: NodeRef) => {
    if (subById.has(ref.id)) { if (ref.cls) addClass(ref.id, ref.cls); return; }
    let n = nodeById.get(ref.id);
    const parent = subgraphStack.at(-1);
    if (!n) {
      n = { id: ref.id, label: ref.label ?? ref.id, classNames: [], parentId: parent };
      if (ref.shape && ref.shape !== 'rect') n.shape = ref.shape;
      nodeById.set(ref.id, n);
      result.nodes.push(n);
    } else {
      if (ref.label !== undefined) {
        n.label = ref.label;
        if (ref.shape && ref.shape !== 'rect') n.shape = ref.shape; else delete n.shape;
      }
      // Mermaid puts a node in the subgraph it's mentioned in, if it had none yet.
      if (!n.parentId && parent) n.parentId = parent;
    }
    if (ref.cls) addClass(ref.id, ref.cls);
  };

  const parseStatement = (st: string): boolean => {
    const g = parseGroup(st, 0);
    if (!g) return false;
    let prev = g.refs;
    let pos = g.end;
    const pending: { refs: NodeRef[] }[] = [{ refs: prev }];
    const links: { from: NodeRef[]; to: NodeRef[]; link: LinkTok }[] = [];
    for (;;) {
      const k = skipWs(st, pos);
      if (k >= st.length) break;
      const l = parseLink(st, k);
      if (!l) return false;
      const nxt = parseGroup(st, l.end);
      if (!nxt) return false;
      links.push({ from: prev, to: nxt.refs, link: l.link });
      pending.push({ refs: nxt.refs });
      prev = nxt.refs;
      pos = nxt.end;
    }
    // commit only after the whole statement parsed
    for (const p of pending) for (const r of p.refs) touchNode(r);
    for (const { from, to, link } of links) {
      for (const a of from) for (const b of to) {
        result.edges.push({
          id: `e${ei++}`, source: a.id, target: b.id,
          label: link.label || undefined,
          lineStyle: link.lineStyle, arrowStart: link.arrowStart, arrowEnd: link.arrowEnd,
        });
      }
    }
    return true;
  };

  lines.forEach((rawLine, idx) => {
    const lineNo = idx + 1 + lineOffset;
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    // Comments & merman directives
    if (trimmed.startsWith('%%')) {
      const body = trimmed.slice(2).trim();
      let m: RegExpExecArray | null;
      if ((m = /^merman:layout\s+(\{.*\})\s*$/.exec(body))) {
        try { result.layout = JSON.parse(m[1]); } catch { result.passthrough!.push(trimmed); }
        return;
      }
      if ((m = /^title:\s*(.+)$/.exec(body))) { result.title = m[1].trim(); return; }
      if ((m = /^legend:\s*(.+)$/.exec(body))) {
        result.legend = {};
        for (const part of m[1].split(',')) {
          const [k, ...v] = part.split('=');
          if (k?.trim() && v.length) result.legend[k.trim()] = v.join('=').trim();
        }
        return;
      }
      result.passthrough!.push(trimmed);
      return;
    }

    for (const st of splitStatements(trimmed)) {
      let m: RegExpExecArray | null;

      if (!sawHeader && (m = /^(flowchart|graph)(?:\s+(TB|TD|BT|RL|LR))?\s*$/i.exec(st))) {
        result.direction = (m[2] ?? 'TB').toUpperCase();
        sawHeader = true;
        continue;
      }
      if ((m = /^direction\s+(TB|TD|BT|RL|LR)$/i.exec(st))) {
        const sub = subById.get(subgraphStack.at(-1) ?? '');
        if (sub) sub.direction = m[1].toUpperCase(); else result.direction = m[1].toUpperCase();
        continue;
      }
      if ((m = /^subgraph\s+(.+)$/.exec(st))) {
        const rest = m[1].trim();
        let id: string, label: string;
        let mm: RegExpExecArray | null;
        if ((mm = /^([\w-]+)\s*\[\s*"?(.*?)"?\s*\]$/.exec(rest))) { id = mm[1]; label = decodeLabel(mm[2]); }
        else if ((mm = /^"(.*)"$/.exec(rest))) { label = decodeLabel(mm[1]); id = label.replace(/[^\w]+/g, '_'); }
        else if (/^[\w-]+$/.test(rest)) { id = rest; label = rest; }
        else { label = rest; id = rest.replace(/[^\w]+/g, '_'); }
        if (nodeById.has(id) || subById.has(id)) {
          // id clash: keep text, suffix id
          let k = 2; while (nodeById.has(`${id}_${k}`) || subById.has(`${id}_${k}`)) k++;
          id = `${id}_${k}`;
        }
        const sub: FlowSubgraph = { id, label, classNames: [], parentId: subgraphStack.at(-1) };
        subById.set(id, sub);
        result.subgraphs.push(sub);
        subgraphStack.push(id);
        continue;
      }
      if (st === 'end') {
        if (subgraphStack.length) subgraphStack.pop();
        else { result.passthrough!.push(st); result.unknown!.push({ line: lineNo, text: st }); }
        continue;
      }
      if ((m = /^classDef\s+([\w,-]+)\s+(.+)$/.exec(st))) {
        for (const name of m[1].split(',')) {
          const existing = result.classDefs.find(c => c.name === name);
          if (existing) existing.rawStyles = m[2].trim();
          else result.classDefs.push({ name, rawStyles: m[2].trim() });
        }
        continue;
      }
      if ((m = /^class\s+([\w,\s-]+?)\s+([\w-]+)$/.exec(st))) {
        for (const id of m[1].split(',').map(x => x.trim()).filter(Boolean)) addClass(id, m[2]);
        continue;
      }
      if ((m = /^style\s+([\w-]+)\s+(.+)$/.exec(st))) {
        result.styles!.push({ id: m[1], raw: m[2].trim() });
        continue;
      }
      if (/^(linkStyle|click|accTitle|accDescr)\b/.test(st)) {
        result.passthrough!.push(st);
        continue;
      }
      // Bare subgraph reference inside a parent subgraph → nest it
      if (/^[\w-]+$/.test(st) && subById.has(st) && subgraphStack.length) {
        const sub = subById.get(st)!;
        if (!sub.parentId && sub.id !== subgraphStack.at(-1)) sub.parentId = subgraphStack.at(-1);
        continue;
      }
      if (parseStatement(st)) continue;

      result.passthrough!.push(st);
      result.unknown!.push({ line: lineNo, text: st });
    }
  });

  return result;
}

// ─── Style helpers ───────────────────────────────────────────────────────────

export function parseClassDefStyles(rawStyles: string): Record<string, string> {
  const css: Record<string, string> = {};
  const parts = rawStyles.split(/,(?![^(]*\))/);
  let isDashed = false;
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const key = part.slice(0, colonIdx).trim();
    const val = part.slice(colonIdx + 1).trim().replace(/;$/, '');
    switch (key) {
      case 'fill': css.backgroundColor = val; break;
      case 'stroke': css.borderColor = val; break;
      case 'stroke-width': css.borderWidth = val; break;
      case 'color': css.color = val; break;
      case 'stroke-dasharray': isDashed = true; break;
    }
  }
  if (isDashed) css.borderStyle = 'dashed';
  return css;
}

export function getStylesForClasses(
  classNames: string[], classDefs: ClassDef[], inline?: string,
): Record<string, string> {
  let combined: Record<string, string> = {};
  for (const name of classNames) {
    const def = classDefs.find(d => d.name === name);
    if (def) combined = { ...combined, ...parseClassDefStyles(def.rawStyles) };
  }
  if (inline) combined = { ...combined, ...parseClassDefStyles(inline) };
  return combined;
}
