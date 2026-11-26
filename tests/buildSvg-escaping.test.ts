import test from 'node:test';
import assert from 'node:assert/strict';
import type { Node } from '@xyflow/react';
import { buildSvg } from '../src/app/utils/exportSvg';

const root = { querySelector: () => null } as unknown as ParentNode;

test('buildSvg escapes text and style values and can omit its background', () => {
  const node = {
    id: 'one', type: 'serviceNode', position: { x: 0, y: 0 },
    measured: { width: 120, height: 50 },
    data: { label: 'A < B & "C"', styles: { backgroundColor: 'red&<blue' } },
  } as unknown as Node;
  const svg = buildSvg([node], [], root, { background: false });
  assert.match(svg, /A &lt; B &amp; &quot;C&quot;/);
  assert.match(svg, /red&amp;&lt;blue/);
  assert.doesNotMatch(svg, /<rect x="-24" y="-24".*fill="#f8fafc"/);
});

test('buildSvg accumulates parent and child positions', () => {
  const group = {
    id: 'group', type: 'subgraphNode', position: { x: 10, y: 20 },
    measured: { width: 100, height: 80 }, data: { label: 'Group' },
  } as unknown as Node;
  const child = {
    id: 'child', type: 'serviceNode', parentId: 'group',
    position: { x: 5, y: 7 }, measured: { width: 20, height: 10 },
    data: { label: 'Child' },
  } as unknown as Node;
  assert.match(buildSvg([group, child], [], root), /<rect x="15" y="27" width="20" height="10"/);
});
