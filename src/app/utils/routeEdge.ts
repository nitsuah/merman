// Edge routing for the canvas: keep the smooth bezier when it is clear of
// other nodes, otherwise find an orthogonal route around the node boxes.
// Pure geometry (no React / DOM) so it is unit-tested in test-roundtrip.ts.

export type Side = 'top' | 'right' | 'bottom' | 'left';
export interface Pt { x: number; y: number }
export interface Rect { id: string; x: number; y: number; w: number; h: number }
/** smart = bezier unless it crosses a node, orthogonal = always routed, curved = plain bezier (pre-v4) */
export type RouteMode = 'smart' | 'orthogonal' | 'curved';
export const ROUTE_MODES: RouteMode[] = ['smart', 'orthogonal', 'curved'];

const DIR: Record<Side, Pt> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

// ─── Bezier (same control points as React Flow's getBezierPath) ─────────────

function controlOffset(distance: number, curvature = 0.25) {
  return distance >= 0 ? 0.5 * distance : curvature * 25 * Math.sqrt(-distance);
}
function control(pos: Side, x1: number, y1: number, x2: number, y2: number): Pt {
  switch (pos) {
    case 'left': return { x: x1 - controlOffset(x1 - x2), y: y1 };
    case 'right': return { x: x1 + controlOffset(x2 - x1), y: y1 };
    case 'top': return { x: x1, y: y1 - controlOffset(y1 - y2) };
    default: return { x: x1, y: y1 + controlOffset(y2 - y1) };
  }
}

/** Points along the bezier React Flow would draw for this edge. */
export function sampleBezier(s: Pt, sp: Side, t: Pt, tp: Side, n = 32): Pt[] {
  const c1 = control(sp, s.x, s.y, t.x, t.y), c2 = control(tp, t.x, t.y, s.x, s.y);
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, v = 1 - u;
    out.push({
      x: v * v * v * s.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u * u * u * t.x,
      y: v * v * v * s.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u * u * u * t.y,
    });
  }
  return out;
}

const inside = (p: Pt, r: Rect, pad: number) =>
  p.x > r.x - pad && p.x < r.x + r.w + pad && p.y > r.y - pad && p.y < r.y + r.h + pad;

/** Does the polyline pass through any rect (inflated by pad)? Samples each segment. */
export function polylineHits(pts: Pt[], rects: Rect[], pad = 4): boolean {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6));
    for (let k = 0; k <= steps; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
      if (rects.some(r => inside(p, r, pad))) return true;
    }
  }
  return false;
}

// ─── Orthogonal router (visibility grid + Dijkstra with bend penalty) ───────

class Heap {
  private a: [number, number][] = [];
  get size() { return this.a.length; }
  push(cost: number, v: number) {
    const a = this.a; a.push([cost, v]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop(): [number, number] {
    const a = this.a; const top = a[0]; const last = a.pop()!;
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

const uniqSorted = (xs: number[]) => [...new Set(xs.map(x => Math.round(x * 10) / 10))].sort((a, b) => a - b);

/**
 * Orthogonal route from handle s (leaving towards sp) to handle t (entering from tp),
 * staying `margin` away from every rect. Returns the corner points (s ... t) or null.
 */
export function routeOrthogonal(s: Pt, sp: Side, t: Pt, tp: Side, rects: Rect[], margin = 16): Pt[] | null {
  const ds = DIR[sp], dt = DIR[tp];
  const stub = margin + 2;
  const s1 = { x: s.x + ds.x * stub, y: s.y + ds.y * stub };
  const t1 = { x: t.x + dt.x * stub, y: t.y + dt.y * stub };
  // only obstacles near the straight corridor matter
  const reach = 220;
  const bx0 = Math.min(s1.x, t1.x) - reach, bx1 = Math.max(s1.x, t1.x) + reach;
  const by0 = Math.min(s1.y, t1.y) - reach, by1 = Math.max(s1.y, t1.y) + reach;
  const obs = rects
    .filter(r => r.x + r.w > bx0 && r.x < bx1 && r.y + r.h > by0 && r.y < by1)
    .map(r => ({ x0: r.x - margin, y0: r.y - margin, x1: r.x + r.w + margin, y1: r.y + r.h + margin }));
  const blocked = (x: number, y: number) => obs.some(o => x > o.x0 + 0.01 && x < o.x1 - 0.01 && y > o.y0 + 0.01 && y < o.y1 - 0.01);
  if (blocked(s1.x, s1.y) || blocked(t1.x, t1.y)) return null;

  const xs = uniqSorted([s1.x, t1.x, (s1.x + t1.x) / 2, ...obs.flatMap(o => [o.x0, o.x1])]);
  const ys = uniqSorted([s1.y, t1.y, (s1.y + t1.y) / 2, ...obs.flatMap(o => [o.y0, o.y1])]);
  const X = xs.length, Y = ys.length;
  if (X * Y > 40000) return null;
  const xi = (x: number) => xs.indexOf(Math.round(x * 10) / 10), yi = (y: number) => ys.indexOf(Math.round(y * 10) / 10);
  const start = yi(s1.y) * X + xi(s1.x), goal = yi(t1.y) * X + xi(t1.x);

  // state = cell * 4 + dir (0 up, 1 right, 2 down, 3 left)
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  const dirOf = (d: Pt) => (d.y < 0 ? 0 : d.x > 0 ? 1 : d.y > 0 ? 2 : 3);
  const BEND = 24;
  const dist = new Float64Array(X * Y * 4).fill(Infinity);
  const prev = new Int32Array(X * Y * 4).fill(-1);
  const heap = new Heap();
  const s0 = start * 4 + dirOf(ds);
  dist[s0] = 0; heap.push(0, s0);
  const wantEnd = dirOf({ x: -dt.x, y: -dt.y });
  const endPenalty = (d: number) => (d === wantEnd ? 0 : d === (wantEnd + 2) % 4 ? BEND * 3 : BEND);
  if (start === goal) return simplify([s, s1, t1, t]);
  let best = -1;
  while (heap.size) {
    const [c, st] = heap.pop();
    if (c > dist[st]) continue;
    const cell = st >> 2, d = st & 3;
    if (cell === goal) { best = st; break; }
    const cx = cell % X, cy = (cell / X) | 0;
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue; // no U-turn in place
      const nx = cx + DX[nd], ny = cy + DY[nd];
      if (nx < 0 || ny < 0 || nx >= X || ny >= Y) continue;
      // the segment between neighbouring grid lines is either fully inside an obstacle or not
      if (blocked((xs[cx] + xs[nx]) / 2, (ys[cy] + ys[ny]) / 2)) continue;
      const ncell = ny * X + nx;
      if (ncell !== goal && blocked(xs[nx], ys[ny])) continue;
      const len = Math.abs(xs[nx] - xs[cx]) + Math.abs(ys[ny] - ys[cy]);
      const ns = ncell * 4 + nd;
      const nc = c + len + (nd === d ? 0 : BEND) + (ncell === goal ? endPenalty(nd) : 0);
      if (nc < dist[ns]) { dist[ns] = nc; prev[ns] = st; heap.push(nc, ns); }
    }
  }
  if (best < 0) return null;
  const cells: Pt[] = [];
  for (let st = best; st >= 0; st = prev[st]) { const cell = st >> 2; cells.push({ x: xs[cell % X], y: ys[(cell / X) | 0] }); }
  cells.reverse();
  return simplify([s, ...cells, t]);
}

/** Drop repeated and collinear points. */
export function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2], b = last!;
      const col = (Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - p.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - p.y) < 0.5);
      if (col) { out[out.length - 1] = p; continue; }
    }
    out.push(p);
  }
  return out;
}

/** SVG path through the points with rounded corners. */
export function roundedPath(pts: Pt[], radius = 10): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const r = Math.min(radius, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const p1 = towards(b, a, r), p2 = towards(b, c, r);
    d += ` L${p1.x},${p1.y} Q${b.x},${b.y} ${p2.x},${p2.y}`;
  }
  const z = pts[pts.length - 1];
  return d + ` L${z.x},${z.y}`;
}
function towards(from: Pt, to: Pt, r: number): Pt {
  const L = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: +(from.x + ((to.x - from.x) * r) / L).toFixed(2), y: +(from.y + ((to.y - from.y) * r) / L).toFixed(2) };
}

export function polylineLength(pts: Pt[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

/** Point at distance `at` along the polyline (clamped). */
export function pointAt(pts: Pt[], at: number): Pt {
  let left = Math.max(0, at);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= L || i === pts.length - 1) {
      const f = L ? Math.min(1, left / L) : 0;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    left -= L;
  }
  return pts[0];
}

export interface EdgeRoute {
  kind: 'bezier' | 'orthogonal';
  /** polyline approximating the drawn path (for anchors / hit tests) */
  points: Pt[];
  /** SVG path for orthogonal routes and displaced beziers; plain bezier paths come from React Flow */
  path?: string;
  label?: Pt;
}

/** Check if two orthogonal polylines share a corridor (overlapping axis-aligned segments). */
function corridorsOverlap(a: Pt[], b: Pt[]): boolean {
  for (let i = 1; i < a.length; i++) {
    const a1 = a[i - 1], a2 = a[i];
    const aHoriz = Math.abs(a1.y - a2.y) < 0.5;
    const aFixed = aHoriz ? a1.y : a1.x;
    const aMin = aHoriz ? Math.min(a1.x, a2.x) : Math.min(a1.y, a2.y);
    const aMax = aHoriz ? Math.max(a1.x, a2.x) : Math.max(a1.y, a2.y);
    for (let j = 1; j < b.length; j++) {
      const b1 = b[j - 1], b2 = b[j];
      const bHoriz = Math.abs(b1.y - b2.y) < 0.5;
      if (aHoriz !== bHoriz) continue;
      const bFixed = bHoriz ? b1.y : b1.x;
      if (Math.abs(aFixed - bFixed) > 0.5) continue;
      const bMin = bHoriz ? Math.min(b1.x, b2.x) : Math.min(b1.y, b2.y);
      const bMax = bHoriz ? Math.max(b1.x, b2.x) : Math.max(b1.y, b2.y);
      if (aMax > bMin && bMax > aMin) return true;
    }
  }
  return false;
}

/**
 * A bezier bowed sideways off the straight line, for an edge whose orthogonal route would
 * share a corridor with another edge. `rank` (1 = first overlap) alternates the side and
 * widens the bow so each further parallel edge lands on its own track. Points, path and
 * label all describe the same curve.
 */
function displacedBezier(s: Pt, sp: Side, t: Pt, tp: Side, rank: number): EdgeRoute {
  const c1 = control(sp, s.x, s.y, t.x, t.y), c2 = control(tp, t.x, t.y, s.x, s.y);
  const len = Math.hypot(t.x - s.x, t.y - s.y) || 1;
  const bow = (rank % 2 ? 1 : -1) * 40 * Math.ceil(rank / 2);
  const dx = (-(t.y - s.y) / len) * bow, dy = ((t.x - s.x) / len) * bow;
  const d1 = { x: c1.x + dx, y: c1.y + dy }, d2 = { x: c2.x + dx, y: c2.y + dy };
  const n = 32, points: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, v = 1 - u;
    points.push({
      x: v * v * v * s.x + 3 * v * v * u * d1.x + 3 * v * u * u * d2.x + u * u * u * t.x,
      y: v * v * v * s.y + 3 * v * v * u * d1.y + 3 * v * u * u * d2.y + u * u * u * t.y,
    });
  }
  return { kind: 'bezier', points, path: `M ${s.x},${s.y} C ${d1.x},${d1.y} ${d2.x},${d2.y} ${t.x},${t.y}`, label: points[n / 2] };
}

/** Decide how to draw one edge. `rects` are all node boxes (absolute); `ends` are the source/target node ids. */
export function routeEdge(
  s: Pt, sp: Side, t: Pt, tp: Side, rects: Rect[], ends: [string, string], mode: RouteMode,
  existingRoutes: Pt[][] = [],
): EdgeRoute {
  const curve = sampleBezier(s, sp, t, tp);
  if (mode === 'curved') return { kind: 'bezier', points: curve };
  const others = rects.filter(r => r.id !== ends[0] && r.id !== ends[1]);
  if (mode === 'smart' && !polylineHits(curve, others)) return { kind: 'bezier', points: curve };
  // self-loops and overlapping ends: the router can't help
  if (ends[0] === ends[1]) return { kind: 'bezier', points: curve };
  const pts = routeOrthogonal(s, sp, t, tp, rects) ?? routeOrthogonal(s, sp, t, tp, others, 10);
  if (!pts) return { kind: 'bezier', points: curve };
  const shared = existingRoutes.filter(r => corridorsOverlap(pts, r)).length;
  if (shared) return displacedBezier(s, sp, t, tp, shared);
  const L = polylineLength(pts);
  return { kind: 'orthogonal', points: pts, path: roundedPath(pts), label: pointAt(pts, L / 2) };
}

/**
 * Where to put the two reconnect anchors. React Flow centres each one `radius`
 * beyond its handle; on short edges the two circles overlap and the target one
 * swallows the source one. Then move both onto the path, a quarter in from each end.
 */
export function reconnectAnchors(
  s: Pt, sp: Side, t: Pt, tp: Side, points: Pt[], radius: number,
): { source: Pt; target: Pt; r: number; adjusted: boolean } {
  const source = { x: s.x + DIR[sp].x * radius, y: s.y + DIR[sp].y * radius };
  const target = { x: t.x + DIR[tp].x * radius, y: t.y + DIR[tp].y * radius };
  if (Math.hypot(source.x - target.x, source.y - target.y) >= 2 * radius + 2) return { source, target, r: radius, adjusted: false };
  const L = polylineLength(points);
  const r = Math.max(8, Math.min(radius, L / 4 - 0.5));
  let a = pointAt(points, r), b = pointAt(points, L - r);
  if (Math.hypot(a.x - b.x, a.y - b.y) < 2 * r) {
    // too short even for that: split them sideways
    const dx = t.x - s.x, dy = t.y - s.y, n = Math.hypot(dx, dy) || 1;
    const px = (-dy / n) * r, py = (dx / n) * r;
    const m = { x: (s.x + t.x) / 2, y: (s.y + t.y) / 2 };
    a = { x: m.x - (dx / n) * r + px, y: m.y - (dy / n) * r + py };
    b = { x: m.x + (dx / n) * r - px, y: m.y + (dy / n) * r - py };
  }
  return { source: a, target: b, r, adjusted: true };
}
