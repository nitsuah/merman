// Low-level scanner for Mermaid flowchart syntax.
// Extracted from parseMermaid.ts — no behavior change.

import type { NodeShape, LineStyle, HeadKind } from './parseMermaid';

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

export interface NodeRef { id: string; label?: string; shape?: NodeShape; cls?: string }

export function skipWs(s: string, i: number): number {
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  return i;
}

export function decodeLabel(raw: string): string {
  return raw.replace(/#quot;/g, '"').replace(/#59;/g, ';');
}

export function parseNodeRef(s: string, i: number): { ref: NodeRef; end: number } | null {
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

export function parseGroup(s: string, i: number): { refs: NodeRef[]; end: number } | null {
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

export interface LinkTok {
  lineStyle: LineStyle; arrowStart: boolean; arrowEnd: boolean;
  startHead?: HeadKind; endHead?: HeadKind; length: number; label?: string;
}

const HEAD: Record<string, HeadKind> = { '<': 'arrow', '>': 'arrow', x: 'cross', o: 'circle' };

// `-- text -->`, `-. text .->`, `== text ==>` (and their open / x / o variants)
const TEXT_LINK_RE = /(<|(?<=\s|^)[xo])?(--|==|-\.)\s+(.+?)\s+(?:(-{2,}|={2,}|\.+-)(>|[xo](?!\w))|(-{3,}|={3,}|\.+-)(?!>))/y;
// `-->`, `--->`, `---`, `-.->`, `-..->`, `==>`, `===`, `--x`, `o--o`, `<-->` ...
const PLAIN_LINK_RE = /(<|(?<=\s|^)[xo](?=[-=]))?(-\.+-|-{2,}|={2,})([>]|[xo](?![\w]))?/y;

function classifyBody(body: string): { lineStyle: LineStyle; length: number } {
  if (body.includes('.')) return { lineStyle: 'dotted', length: Math.max(1, (body.match(/\./g) ?? []).length) };
  if (body.startsWith('=')) return { lineStyle: 'thick', length: Math.max(1, body.length - 1) };
  return { lineStyle: 'solid', length: Math.max(1, body.length - 1) };
}

function makeTok(start: string | undefined, body: string, end: string | undefined): LinkTok {
  const { lineStyle, length: rawLen } = classifyBody(body);
  // `---` (open, no head) is the 1-length form; `----` is 2
  const length = !end && lineStyle !== 'dotted' ? Math.max(1, rawLen - 1) : rawLen;
  const tok: LinkTok = { lineStyle, length, arrowStart: !!start, arrowEnd: !!end };
  if (start && HEAD[start] !== 'arrow') tok.startHead = HEAD[start];
  if (end && HEAD[end] !== 'arrow') tok.endHead = HEAD[end];
  return tok;
}

function readPipeLabel(s: string, k: number): { label: string; end: number } | null {
  // |label| or |"label with | pipes"|
  let j = skipWs(s, k + 1);
  if (s[j] === '"') {
    const q = s.indexOf('"', j + 1);
    if (q !== -1) {
      const close = skipWs(s, q + 1);
      if (s[close] === '|') return { label: decodeLabel(s.slice(j + 1, q)), end: close + 1 };
    }
  }
  const c = s.indexOf('|', k + 1);
  if (c === -1) return null;
  return { label: decodeLabel(s.slice(k + 1, c).trim()), end: c + 1 };
}

const INVISIBLE_LINK_RE = /~{3,}/y;

export function parseLink(s: string, i: number): { link: LinkTok; end: number } | null {
  i = skipWs(s, i);
  let link: LinkTok | null = null;
  let j = i;

  INVISIBLE_LINK_RE.lastIndex = i;
  const inv = INVISIBLE_LINK_RE.exec(s);
  if (inv) return { link: { lineStyle: 'invisible', length: Math.max(1, inv[0].length - 2), arrowStart: false, arrowEnd: false }, end: i + inv[0].length };

  TEXT_LINK_RE.lastIndex = i;
  let m = TEXT_LINK_RE.exec(s);
  if (m) {
    const opener = m[2], closerBody = m[4] ?? m[6], head = m[5];
    const lineStyle: LineStyle = opener === '-.' ? 'dotted' : opener === '==' ? 'thick' : 'solid';
    const length = lineStyle === 'dotted'
      ? Math.max(1, (closerBody.match(/\./g) ?? []).length)
      : head ? Math.max(1, closerBody.length - 1) : Math.max(1, closerBody.length - 2);
    link = { lineStyle, length, arrowStart: !!m[1], arrowEnd: !!head };
    if (m[1] && HEAD[m[1]] !== 'arrow') link.startHead = HEAD[m[1]];
    if (head && HEAD[head] !== 'arrow') link.endHead = HEAD[head];
    link.label = decodeLabel(m[3].trim().replace(/^"(.*)"$/, '$1'));
    j = i + m[0].length;
  } else {
    PLAIN_LINK_RE.lastIndex = i;
    m = PLAIN_LINK_RE.exec(s);
    if (!m) return null;
    // a lone "--" / "==" with no head is not a link
    if ((m[2] === '--' || m[2] === '==') && !m[3] && !m[1]) return null;
    link = makeTok(m[1], m[2], m[3]);
    j = i + m[0].length;
  }

  const k = skipWs(s, j);
  if (s[k] === '|') {
    const pl = readPipeLabel(s, k);
    if (!pl) return null;
    link.label = pl.label;
    j = pl.end;
  }
  return { link, end: j };
}

/** Split a line into statements on `;` that are outside quotes / brackets. */
export function splitStatements(line: string): string[] {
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