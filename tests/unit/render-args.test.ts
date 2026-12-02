// @ts-expect-error plain JS module without types
import { ROUTES, routeHash } from '../../scripts/render-args.mjs';
import { test } from 'node:test';
import assertStrict from 'node:assert/strict';

// Cover: no flag gives ''
test('no --route flag', () => {
  assertStrict.strictEqual(routeHash([]), '');
});

// Cover: each mode gives &route=<mode>
ROUTES.forEach(mode => {
  test(`--route ${mode}`, () => {
    assertStrict.strictEqual(routeHash(['--route', mode]), `&route=${mode}`);
  });
});

// Cover: unknown value gives null
test('unknown --route value', () => {
  assertStrict.strictEqual(routeHash(['--route', 'unknown']), null);
});

// Cover: missing value gives null
test('missing --route value', () => {
  assertStrict.strictEqual(routeHash(['--route']), null);
});

// Cover: ROUTES deep-equals ROUTE_MODES
test('ROUTES equals ROUTE_MODES', async () => {
  const routeEdge = await import('../../src/app/utils/routeEdge');
  assertStrict.deepStrictEqual(ROUTES, routeEdge.ROUTE_MODES);
});
