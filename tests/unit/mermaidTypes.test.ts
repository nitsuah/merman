import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeKeys } from '../../src/app/utils/mermaidTypes';

// Empty, repeated and reversed pairs are covered in parse-helpers.test.ts.
test('edgeKeys counts each target separately for the same source', () => {
  const edges = [{ source: 'A', target: 'B' }, { source: 'A', target: 'C' }];
  assert.deepEqual(edgeKeys(edges), ['A>B#0', 'A>C#0']);
});
