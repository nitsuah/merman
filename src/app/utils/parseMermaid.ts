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

/** `invisible` is Mermaid's `~~~`: laid out like a link but not drawn. */
export type LineStyle = 'solid' | 'dotted' | 'thick' | 'invisible';

/** Arrowhead drawn when arrowStart/arrowEnd is set: arrow (default), cross (x) or circle (o). */
export type HeadKind = 'arrow' | 'cross' | 'circle';

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  lineStyle: LineStyle;
  arrowStart: boolean;
  arrowEnd: boolean;
  startHead?: HeadKind;
  endHead?: HeadKind;
  /** extra link length: 1 = normal (`-->`), 2 = `--->`, ... */
  length?: number;
  sourceHandle?: string;
  targetHandle?: string;
  /** raw CSS from `linkStyle <index> ...` (e.g. `stroke:#f00,stroke-width:2px`) */
  linkStyle?: string;
}

/** Stable key per edge: `source>target#n` (n = occurrence among same-direction pairs). */
export function edgeKeys(edges: Pick<FlowEdge, 'source' | 'target'>[]): string[] {
  const seen = new Map<string, number>();
  return edges.map(e => {
    const base = `${e.source}>${e.target}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}#${n}`;
  });
}

/**
 * A line kept verbatim (comment, linkStyle, click, unparsed statement).
 * `after` anchors it to the element it followed in the source so the
 * serializer can put it back in the same place.
 */
export interface PassLine {
  text: string;
  /** anchor key: start | header | sg:ID | dir:ID | end:ID | node:ID | edge:KEY | classDef:NAME | class:CLS | style:ID */
  after: string;
  /** enclosing subgraph id at the time it was read */
  scope?: string;
  unknown?: boolean;
}

export interface DiagramLayout {
  /** node/subgraph id -> [x, y] (relative to parent subgraph, React Flow coords) */
  n?: Record<string, [number, number]>;
  /** subgraph id -> [width, height] */
  s?: Record<string, [number, number]>;
  /** edge key (`source>target#n`, or a legacy numeric index) -> [sourceHandle, targetHandle] */
  e?: Record<string, [string, string]>;
}

export interface UnknownLine {
  line: number;
  text: string;
}

export interface ClickHandler {
  targetId: string;
  url: string;
  tooltip?: string;
  /** anchor where this click statement appeared in the source (for re-emission at same position) */
  sourceAnchor?: string;
  /** anchor assigned to this click statement itself (for passthrough lines that follow it) */
  ownAnchor?: string;
}

export interface ParsedDiagram {
  direction: string;
  nodes: FlowNode[];
  subgraphs: FlowSubgraph[];
  edges: FlowEdge[];
  classDefs: ClassDef[];
  /** `style id css` statements */
  styles?: { id: string; raw: string }[];
  /** raw CSS from `linkStyle default ...` */
  linkStyleDefault?: string;
  title?: string;
  /** className -> legend label (from `%% legend:` comment) */
  legend?: Record<string, string>;
  layout?: DiagramLayout;
  /** lines kept verbatim (comments, linkStyle, click, unparsed statements) */
  passthrough?: PassLine[];
  /** statements we could not parse (subset of passthrough) */
  unknown?: UnknownLine[];
  /** parsed click handlers */
  clickHandlers?: ClickHandler[];
}

// Re-export scanner symbols so serializeMermaid.ts and others still import them from './parseMermaid'
export {
  SHAPES,
  shapeDelims,
  skipWs,
  parseNodeRef,
  parseGroup,
  parseLink,
  splitStatements,
  decodeLabel,
} from './mermaidScanner';
export type { NodeRef, LinkTok } from './mermaidScanner';

// ─── Main parser ─────────────────────────────────────────────────────────────

import type { NodeRef, LinkTok } from './mermaidScanner';
import { skipWs, parseGroup, parseLink, splitStatements, decodeLabel } from './mermaidScanner';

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
  let anchor = 'start';
  const linkStyles: { target: string; raw: string; anchor: string; scope?: string }[] = [];
  const pairCount = new Map<string, number>();
  const keep = (text: string, unknown = false, lineNo = 0) => {
    const p: PassLine = { text, after: anchor, scope: subgraphStack.at(-1) };
    if (unknown) { p.unknown = true; result.unknown!.push({ line: lineNo, text }); }
    result.passthrough!.push(p);
  };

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
    if (!links.length) anchor = `node:${pending.at(-1)!.refs.at(-1)!.id}`;
    for (const { from, to, link } of links) {
      for (const a of from) for (const b of to) {
        const e: FlowEdge = {
          id: `e${ei++}`, source: a.id, target: b.id,
          label: link.label || undefined,
          lineStyle: link.lineStyle, arrowStart: link.arrowStart, arrowEnd: link.arrowEnd,
        };
        if (link.startHead) e.startHead = link.startHead;
        if (link.endHead) e.endHead = link.endHead;
        if (link.length > 1) e.length = link.length;
        result.edges.push(e);
        const base = `${a.id}>${b.id}`;
        const n = pairCount.get(base) ?? 0;
        pairCount.set(base, n + 1);
        anchor = `edge:${base}#${n}`;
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
        try { result.layout = JSON.parse(m[1]); } catch { keep(trimmed); }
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
      keep(trimmed);
      return;
    }

    for (const st of splitStatements(trimmed)) {
      let m: RegExpExecArray | null;

      if (!sawHeader && (m = /^(flowchart|graph)(?:\s+(TB|TD|BT|RL|LR))?\s*$/i.exec(st))) {
        result.direction = (m[2] ?? 'TB').toUpperCase();
        sawHeader = true;
        anchor = 'header';
        continue;
      }
      if ((m = /^direction\s+(TB|TD|BT|RL|LR)$/i.exec(st))) {
        const sub = subById.get(subgraphStack.at(-1) ?? '');
        if (sub) { sub.direction = m[1].toUpperCase(); anchor = `dir:${sub.id}`; } else result.direction = m[1].toUpperCase();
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
        anchor = `sg:${id}`;
        continue;
      }
      if (st === 'end') {
        if (subgraphStack.length) anchor = `end:${subgraphStack.pop()}`;
        else keep(st, true, lineNo);
        continue;
      }
      if ((m = /^classDef\s+([\w,-]+)\s+(.+)$/.exec(st))) {
        for (const name of m[1].split(',')) {
          const existing = result.classDefs.find(c => c.name === name);
          if (existing) existing.rawStyles = m[2].trim();
          else result.classDefs.push({ name, rawStyles: m[2].trim() });
          anchor = `classDef:${name}`;
        }
        continue;
      }
      if ((m = /^class\s+([\w,\s-]+?)\s+([\w-]+)$/.exec(st))) {
        for (const id of m[1].split(',').map(x => x.trim()).filter(Boolean)) addClass(id, m[2]);
        anchor = `class:${m[2]}`;
        continue;
      }
      if ((m = /^style\s+([\w-]+)\s+(.+)$/.exec(st))) {
        result.styles!.push({ id: m[1], raw: m[2].trim() });
        anchor = `style:${m[1]}`;
        continue;
      }
      if ((m = /^linkStyle\s+(default|\d+(?:\s*,\s*\d+)*)\s+(.+?);?$/.exec(st))) {
        linkStyles.push({ target: m[1], raw: m[2].trim(), anchor, scope: subgraphStack.at(-1) });
        continue;
      }
      if ((m = /^click\s+([\w-]+)\s+"([^"]+)"(?:\s+"([^"]+)")?$/.exec(st))) {
        const targetId = m[1];
        const url = m[2];
        const tooltip = m[3];
        if (!result.clickHandlers) result.clickHandlers = [];
        const idx = result.clickHandlers.length;
        const ownAnchor = `click:${targetId}#${idx}`;
        result.clickHandlers.push({ targetId, url, tooltip, sourceAnchor: anchor, ownAnchor });
        anchor = ownAnchor;
        continue;
      }
      if (/^(linkStyle|accTitle|accDescr)\b/.test(st)) {
        keep(st);
        continue;
      }
      // Bare subgraph reference inside a parent subgraph → nest it
      if (/^[\w-]+$/.test(st) && subById.has(st) && subgraphStack.length) {
        const sub = subById.get(st)!;
        if (!sub.parentId && sub.id !== subgraphStack.at(-1)) sub.parentId = subgraphStack.at(-1);
        continue;
      }
      if (parseStatement(st)) continue;

      keep(st, true, lineNo);
    }
  });

  // linkStyle indices refer to links in source order, so apply them once all are read.
  for (const ls of linkStyles) {
    if (ls.target === 'default') { result.linkStyleDefault = ls.raw; continue; }
    const idx = ls.target.split(',').map(x => Number(x.trim()));
    if (idx.every(i => i < result.edges.length)) {
      for (const i of idx) result.edges[i].linkStyle = ls.raw;
    } else {
      // out of range: Mermaid would reject it; keep the line as written
      result.passthrough!.push({ text: `linkStyle ${ls.target} ${ls.raw}`, after: ls.anchor, scope: ls.scope });
    }
  }

  return result;
}

// ─── Style helpers ───────────────────────────────────────────────────────────

export function parseClassDefStyles(rawStyles: string): Record<string, string> {
  const css: Record<string, string> = {};
  const parts: string[] = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < rawStyles.length; i++) {
    const ch = rawStyles[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(rawStyles.slice(last, i));
      last = i + 1;
    }
  }
  parts.push(rawStyles.slice(last));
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