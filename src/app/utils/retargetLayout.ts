import type { ParsedDiagram, DiagramLayout } from './parseMermaid';
import { NODE_W, NODE_H, rankdir } from './diagramToFlow';

/** Last measured on-screen node sizes (filled by the editor; used to transpose accurately). */
export const measuredSizes = new Map<string, { w: number; h: number }>();

const GROUP_PAD_X = 40;
const GROUP_PAD_Y = 72; // header + padding

const horiz = (d: string) => { const r = rankdir(d); return r === 'LR' || r === 'RL'; };
const mirrored = (d: string) => { const r = rankdir(d); return r === 'RL' || r === 'BT'; };

/** Map a vector from one flow direction to another (rank axis follows the flow). */
function mapVec(x: number, y: number, from: string, to: string): [number, number] {
  let r = horiz(from) ? x : y;
  const c = horiz(from) ? y : x;
  if (mirrored(from)) r = -r;
  if (mirrored(to)) r = -r;
  return horiz(to) ? [r, c] : [c, r];
}

const SIDES: Record<string, [number, number]> = { t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0] };
function mapSide(side: string, from: string, to: string): string {
  const v = SIDES[side];
  if (!v) return side;
  const [x, y] = mapVec(v[0], v[1], from, to);
  return Object.entries(SIDES).find(([, s]) => s[0] === x && s[1] === y)?.[0] ?? side;
}

/**
 * Re-orient saved manual positions for a new diagram direction instead of
 * discarding them: each scope (root or a subgraph) is rotated/mirrored about
 * its own content, group sizes are swapped when the axis changes, and manual
 * edge handles are rotated with it. Returns undefined when there is no layout.
 */
export function retargetLayout(d: ParsedDiagram, to: string): DiagramLayout | undefined {
  const L = d.layout;
  if (!L?.n || !Object.keys(L.n).length) return undefined;
  const from = d.direction;
  if (rankdir(from) === rankdir(to)) return L;
  const swap = horiz(from) !== horiz(to);

  const n: Record<string, [number, number]> = {};
  const s: Record<string, [number, number]> = {};
  for (const [id, [w, h]] of Object.entries(L.s ?? {})) s[id] = swap ? [h, w] : [w, h];

  const sizeOld = (id: string) => {
    if (L.s?.[id]) return { w: L.s[id][0], h: L.s[id][1] };
    return measuredSizes.get(id) ?? { w: NODE_W, h: NODE_H };
  };
  const sizeNew = (id: string) => (s[id] ? { w: s[id][0], h: s[id][1] } : sizeOld(id));

  const scopes = new Map<string, string[]>();
  const add = (scope: string, id: string) => { if (!scopes.has(scope)) scopes.set(scope, []); scopes.get(scope)!.push(id); };
  for (const x of d.nodes) if (L.n[x.id]) add(x.parentId ?? '', x.id);
  for (const x of d.subgraphs) if (L.n[x.id]) add(x.parentId ?? '', x.id);

  const depth = (id: string): number => { const g = d.subgraphs.find(x => x.id === id); return g?.parentId ? 1 + depth(g.parentId) : id ? 1 : 0; };
  const ordered = [...scopes.entries()].sort((a, b) => depth(b[0]) - depth(a[0]));
  for (const [scope, ids] of ordered) {
    const centers = ids.map(id => {
      const [x, y] = L.n![id]; const o = sizeOld(id);
      const [cx, cy] = mapVec(x + o.w / 2, y + o.h / 2, from, to);
      const nw = sizeNew(id);
      return { id, x: cx - nw.w / 2, y: cy - nw.h / 2, w: nw.w, h: nw.h };
    });
    const minX = Math.min(...centers.map(c => c.x)), minY = Math.min(...centers.map(c => c.y));
    const offX = scope ? GROUP_PAD_X : 0, offY = scope ? GROUP_PAD_Y : 0;
    let maxX = 0, maxY = 0;
    for (const c of centers) {
      const x = Math.round(c.x - minX + offX), y = Math.round(c.y - minY + offY);
      n[c.id] = [x, y];
      maxX = Math.max(maxX, x + c.w); maxY = Math.max(maxY, y + c.h);
    }
    // make sure the group still contains its children
    if (scope && s[scope]) s[scope] = [Math.max(s[scope][0], maxX + GROUP_PAD_X), Math.max(s[scope][1], maxY + GROUP_PAD_X)];
  }

  const out: DiagramLayout = { n, s };
  if (L.e) {
    out.e = {};
    for (const [k, [a, b]] of Object.entries(L.e)) out.e[k] = [mapSide(a, from, to), mapSide(b, from, to)];
  }
  return out;
}
