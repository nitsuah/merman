import test from 'node:test';
import assert from 'node:assert/strict';
import type { Node } from '@xyflow/react';
import { buildSvg } from '../src/app/utils/exportSvg';

const root = { querySelector: () => null } as unknown as ParentNode;

test('buildSvg uses the 100x100 fallback bounds when there are no drawable nodes', () => {
  const svg = buildSvg([], [], root);
  assert.match(svg, /viewBox="-24 -24 148 148"/);
  assert.match(svg, /width="148" height="148"/);
});

test('buildSvg applies default and explicit padding to measured node bounds', () => {
  const node = {
    id: 'one', type: 'serviceNode', position: { x: 10, y: 20 },
    measured: { width: 30, height: 40 }, data: { label: 'One' },
  } as unknown as Node;
  assert.match(buildSvg([node], [], root), /viewBox="-14 -4 78 88"/);
  assert.match(buildSvg([node], [], root, { padding: 5 }), /viewBox="5 15 40 50"/);
});
