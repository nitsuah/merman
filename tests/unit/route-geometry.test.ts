import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { polylineLength, simplify, pointAt, roundedPath, sampleBezier, type Pt } from '../../src/app/utils/routeEdge.js';

describe('routeEdge geometry', () => {
  describe('polylineLength', () => {
    test('two points (3-4-5 triangle) gives 5', () => {
      const pts: Pt[] = [{ x: 0, y: 0 }, { x: 3, y: 4 }];
      assert.equal(polylineLength(pts), 5);
    });

    test('three points (0,0) (10,0) (10,5) gives 15', () => {
      const pts: Pt[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }];
      assert.equal(polylineLength(pts), 15);
    });

    test('fewer than 2 points gives 0', () => {
      assert.equal(polylineLength([]), 0);
      assert.equal(polylineLength([{ x: 5, y: 5 }]), 0);
    });
  });

  describe('simplify', () => {
    test('repeated points within 0.5 collapse', () => {
      const pts: Pt[] = [{ x: 0, y: 0 }, { x: 0.2, y: 0.1 }, { x: 0.3, y: 0.2 }, { x: 10, y: 10 }];
      const out = simplify(pts);
      assert.deepEqual(out, [{ x: 0, y: 0 }, { x: 10, y: 10 }]);
    });

    test('collinear middle points are dropped', () => {
      const pts: Pt[] = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
      const out = simplify(pts);
      assert.deepEqual(out, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
    });

    test('L-shape is unchanged', () => {
      const pts: Pt[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
      const out = simplify(pts);
      assert.deepEqual(out, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
    });
  });

  describe('pointAt', () => {
    const pts: Pt[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];

    test('distance 0 is start point', () => {
      const p = pointAt(pts, 0);
      assert.deepEqual(p, { x: 0, y: 0 });
    });

    test('distance 5 on first segment', () => {
      const p = pointAt(pts, 5);
      assert.deepEqual(p, { x: 5, y: 0 });
    });

    test('distance 15 is middle of second segment', () => {
      const p = pointAt(pts, 15);
      assert.deepEqual(p, { x: 10, y: 5 });
    });

    test('negative distance clamps to start', () => {
      const p = pointAt(pts, -10);
      assert.deepEqual(p, { x: 0, y: 0 });
    });

    test('distance beyond end clamps to last point', () => {
      const p = pointAt(pts, 999);
      assert.deepEqual(p, { x: 10, y: 10 });
    });
  });

  describe('roundedPath', () => {
    test('fewer than 2 points gives empty string', () => {
      assert.equal(roundedPath([]), '');
      assert.equal(roundedPath([{ x: 5, y: 5 }]), '');
    });

    test('two points gives M...L... with no Q', () => {
      const d = roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
      assert.ok(d.startsWith('M0,0'));
      assert.ok(d.endsWith('L10,0'));
      assert.ok(!d.includes('Q'));
    });

    test('three-point corner contains exactly one Q whose control point is the corner', () => {
      const d = roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 10);
      const qCount = (d.match(/Q/g) || []).length;
      assert.equal(qCount, 1);
      // The Q control point should be the corner (10,0)
      assert.ok(d.includes('Q10,0'));
    });
  });

  describe('sampleBezier', () => {
    test('default n=32 returns 33 points', () => {
      const pts = sampleBezier({ x: 0, y: 0 }, 'right', { x: 100, y: 0 }, 'left');
      assert.equal(pts.length, 33);
    });

    test('first point equals source', () => {
      const pts = sampleBezier({ x: 0, y: 0 }, 'right', { x: 100, y: 0 }, 'left');
      assert.deepEqual(pts[0], { x: 0, y: 0 });
    });

    test('last point equals target', () => {
      const pts = sampleBezier({ x: 0, y: 0 }, 'right', { x: 100, y: 0 }, 'left');
      assert.deepEqual(pts[pts.length - 1], { x: 100, y: 0 });
    });

    test('with n=4 returns 5 points', () => {
      const pts = sampleBezier({ x: 0, y: 0 }, 'right', { x: 100, y: 0 }, 'left', 4);
      assert.equal(pts.length, 5);
    });
  });
});
