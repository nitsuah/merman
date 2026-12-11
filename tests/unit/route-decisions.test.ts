import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  polylineHits, reconnectAnchors, routeEdge, routeOrthogonal, type Pt, type Rect,
} from '../../src/app/utils/routeEdge';

const S: Pt = { x: 0, y: 0 };
const T: Pt = { x: 400, y: 0 };
const ENDS: [string, string] = ['a', 'b'];
// A box sitting right on the straight path between the two ends.
const BLOCKER: Rect = { id: 'x', x: 180, y: -20, w: 40, h: 40 };

describe('polylineHits', () => {
  const line: Pt[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];

  it('is true when a rect overlaps the line', () => {
    assert.equal(polylineHits(line, [{ id: 'r', x: 40, y: -10, w: 20, h: 20 }]), true);
  });

  it('is false for a far rect or no rects', () => {
    assert.equal(polylineHits(line, [{ id: 'r', x: 40, y: 100, w: 20, h: 20 }]), false);
    assert.equal(polylineHits(line, []), false);
  });
});

describe('routeEdge', () => {
  it('curved mode always returns a bezier, even with a blocker', () => {
    const route = routeEdge(S, 'right', T, 'left', [BLOCKER], ENDS, 'curved');
    assert.equal(route.kind, 'bezier');
    assert.ok(route.points && route.points.length > 1);
  });

  it('smart mode keeps the bezier when nothing is in the way', () => {
    assert.equal(routeEdge(S, 'right', T, 'left', [], ENDS, 'smart').kind, 'bezier');
  });

  it('smart mode routes orthogonally around a blocker', () => {
    const route = routeEdge(S, 'right', T, 'left', [BLOCKER], ENDS, 'smart');
    assert.equal(route.kind, 'orthogonal');
    assert.ok(route.path && route.path.length > 0);
    assert.ok(route.points && route.points.length > 1);
    assert.ok(route.label);
  });

  it('orthogonal mode is orthogonal with no obstacle', () => {
    const route = routeEdge(S, 'right', T, 'left', [], ENDS, 'orthogonal');
    assert.equal(route.kind, 'orthogonal');
    assert.ok(route.path);
  });

  it('self-loops stay bezier in every mode', () => {
    for (const mode of ['smart', 'orthogonal', 'curved'] as const) {
      assert.equal(routeEdge(S, 'right', S, 'left', [BLOCKER], ['a', 'a'], mode).kind, 'bezier', mode);
    }
  });

  const maxOffset = (pts: Pt[], axis: 'x' | 'y') => Math.max(...pts.map(p => Math.abs(p[axis])));

  it('bows a displaced bezier off an overlapping horizontal route (points match path)', () => {
    const existing = [[{ x: 0, y: 0 }, { x: 400, y: 0 }]];
    const route = routeEdge(S, 'right', T, 'left', [], ENDS, 'orthogonal', existing);
    assert.equal(route.kind, 'bezier');
    assert.ok(maxOffset(route.points, 'y') > 20, 'curve leaves the straight line');
    assert.deepEqual(route.points[0], S);
    assert.deepEqual(route.points[route.points.length - 1], T);
    assert.match(route.path ?? '', /^M 0,0 C .* 400,0$/);
    assert.ok(route.label && Math.abs(route.label.y) > 20, 'label rides the displaced curve');
  });

  it('bows a displaced bezier off an overlapping vertical route', () => {
    const existing = [[{ x: 0, y: 0 }, { x: 0, y: 400 }]];
    const route = routeEdge({ x: 0, y: 0 }, 'bottom', { x: 0, y: 400 }, 'top', [], ENDS, 'orthogonal', existing);
    assert.equal(route.kind, 'bezier');
    assert.ok(maxOffset(route.points, 'x') > 20);
  });

  it('puts a third parallel edge on its own track', () => {
    const direct = [{ x: 0, y: 0 }, { x: 400, y: 0 }];
    const one = routeEdge(S, 'right', T, 'left', [], ENDS, 'orthogonal', [direct]);
    const two = routeEdge(S, 'right', T, 'left', [], ENDS, 'orthogonal', [direct, direct]);
    assert.notDeepEqual(one.points, two.points);
  });

  it('keeps orthogonal when no corridor overlap (different y)', () => {
    const existing = [[{ x: 0, y: 0 }, { x: 0, y: -50 }, { x: 400, y: -50 }, { x: 400, y: 0 }]];
    const route = routeEdge({ x: 0, y: 100 }, 'right', { x: 400, y: 100 }, 'left', [], ENDS, 'orthogonal', existing);
    assert.equal(route.kind, 'orthogonal');
  });

  it('keeps orthogonal when an existing U-shaped route only shares endpoints', () => {
    const existing = [[{ x: 0, y: 0 }, { x: 0, y: -50 }, { x: 400, y: -50 }, { x: 400, y: 0 }]];
    const route = routeEdge(S, 'right', T, 'left', [], ENDS, 'orthogonal', existing);
    assert.equal(route.kind, 'orthogonal');
  });

  it('keeps orthogonal when no existing routes', () => {
    const route = routeEdge(S, 'right', T, 'left', [], ENDS, 'orthogonal', []);
    assert.equal(route.kind, 'orthogonal');
    assert.ok(route.points.length > 1);
  });
});

describe('routeOrthogonal', () => {
  it('returns an axis-aligned polyline from the source to the target', () => {
    const pts = routeOrthogonal(S, 'right', T, 'left', []);
    assert.ok(pts && pts.length >= 2);
    assert.deepEqual(pts[0], S);
    assert.deepEqual(pts[pts.length - 1], T);
    for (let i = 1; i < pts.length; i++) {
      assert.ok(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y, `segment ${i} is not axis-aligned`);
    }
  });

  it('detours around a blocker with axis-aligned segments', () => {
    const pts = routeOrthogonal(S, 'right', T, 'left', [BLOCKER]);
    assert.ok(pts);
    assert.ok(pts.length > 2);
    for (let i = 1; i < pts.length; i++) {
      assert.ok(pts[i].x === pts[i - 1].x || pts[i].y === pts[i - 1].y, `segment ${i} is not axis-aligned`);
    }
    assert.equal(polylineHits(pts, [BLOCKER], 0), false);
  });
});

describe('reconnectAnchors', () => {
  it('offsets both anchors by the radius on a long edge', () => {
    const pts: Pt[] = [S, T];
    const a = reconnectAnchors(S, 'right', T, 'left', pts, 12);
    assert.equal(a.adjusted, false);
    assert.equal(a.r, 12);
    assert.deepEqual(a.source, { x: 12, y: 0 });
    assert.deepEqual(a.target, { x: 388, y: 0 });
  });

  it('pulls the anchors onto the path on a very short edge', () => {
    const end: Pt = { x: 10, y: 0 };
    const a = reconnectAnchors(S, 'right', end, 'left', [S, end], 12);
    assert.equal(a.adjusted, true);
    assert.ok(a.r >= 4 && a.r <= 12);
    assert.ok(Math.hypot(a.source.x - a.target.x, a.source.y - a.target.y) >= 2 * a.r - 1e-9);
  });

  it('overlapping anchors on very short route: adjusted true, finite coords, separated', () => {
    // Very short horizontal edge: source and target only 8px apart, radius 12
    const end: Pt = { x: 8, y: 0 };
    const a = reconnectAnchors(S, 'right', end, 'left', [S, end], 12);
    assert.equal(a.adjusted, true);
    // finite coordinates (no NaN/Infinity)
    assert.ok(Number.isFinite(a.source.x) && Number.isFinite(a.source.y));
    assert.ok(Number.isFinite(a.target.x) && Number.isFinite(a.target.y));
    // anchors separated by at least 2 * r
    const dist = Math.hypot(a.source.x - a.target.x, a.source.y - a.target.y);
    assert.ok(dist >= 2 * a.r - 1e-9);
    // radius reduced but not below minimum
    assert.ok(a.r >= 4 && a.r <= 12);
  });

  it('non-overlap route preserves original anchor offsets (adjusted false)', () => {
    // Edge long enough that default anchors don't overlap: 100px apart, radius 12
    // Default anchors would be at x=12 and x=88, distance = 76 >= 2*12+2=26
    const end: Pt = { x: 100, y: 0 };
    const a = reconnectAnchors(S, 'right', end, 'left', [S, end], 12);
    assert.equal(a.adjusted, false);
    assert.equal(a.r, 12);
    assert.deepEqual(a.source, { x: 12, y: 0 });
    assert.deepEqual(a.target, { x: 88, y: 0 });
  });

  it('8px edge: min radius 8, adjusted true, anchors separated by >= 2*r', () => {
    const end: Pt = { x: 8, y: 0 };
    const a = reconnectAnchors(S, 'right', end, 'left', [S, end], 12);
    assert.equal(a.adjusted, true);
    assert.equal(a.r, 8);
    const dist = Math.hypot(a.source.x - a.target.x, a.source.y - a.target.y);
    assert.ok(dist >= 2 * a.r - 1e-9);
  });

  it('10px edge: min radius 8, adjusted true, anchors separated by >= 2*r', () => {
    const end: Pt = { x: 10, y: 0 };
    const a = reconnectAnchors(S, 'right', end, 'left', [S, end], 12);
    assert.equal(a.adjusted, true);
    assert.equal(a.r, 8);
    const dist = Math.hypot(a.source.x - a.target.x, a.source.y - a.target.y);
    assert.ok(dist >= 2 * a.r - 1e-9);
  });

  it('100px edge: no adjustment, radius 12', () => {
    const end: Pt = { x: 100, y: 0 };
    const a = reconnectAnchors(S, 'right', end, 'left', [S, end], 12);
    assert.equal(a.adjusted, false);
    assert.equal(a.r, 12);
    assert.deepEqual(a.source, { x: 12, y: 0 });
    assert.deepEqual(a.target, { x: 88, y: 0 });
  });

  it('400px edge: no adjustment, radius 12', () => {
    const end: Pt = { x: 400, y: 0 };
    const a = reconnectAnchors(S, 'right', end, 'left', [S, end], 12);
    assert.equal(a.adjusted, false);
    assert.equal(a.r, 12);
    assert.deepEqual(a.source, { x: 12, y: 0 });
    assert.deepEqual(a.target, { x: 388, y: 0 });
  });
});
