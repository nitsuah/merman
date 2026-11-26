import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MarkerType } from '@xyflow/react';
import { markerFor } from '../../src/app/utils/diagramToFlow';
import { linkToken } from '../../src/app/utils/serializeMermaid';

describe('linkToken', () => {
  it('builds solid tokens', () => {
    assert.equal(linkToken({ lineStyle: 'solid', arrowEnd: true, length: 1 }), '-->');
    assert.equal(linkToken({ lineStyle: 'solid', length: 1 }), '---');
    assert.equal(linkToken({ lineStyle: 'solid', arrowStart: true, arrowEnd: true, length: 1 }), '<-->');
  });

  it('builds dotted and thick tokens', () => {
    assert.equal(linkToken({ lineStyle: 'dotted', arrowEnd: true, length: 1 }), '-.->');
    assert.equal(linkToken({ lineStyle: 'dotted', length: 1 }), '-.-');
    assert.equal(linkToken({ lineStyle: 'thick', arrowEnd: true, length: 1 }), '==>');
    assert.equal(linkToken({ lineStyle: 'thick', length: 1 }), '===');
  });

  it('lengthens the body with length, treating undefined and 0 as 1', () => {
    assert.equal(linkToken({ lineStyle: 'solid', arrowEnd: true, length: 2 }), '--->');
    assert.equal(linkToken({ lineStyle: 'solid', arrowEnd: true, length: 3 }), '---->');
    assert.equal(linkToken({ lineStyle: 'solid', arrowEnd: true }), '-->');
    assert.equal(linkToken({ lineStyle: 'solid', arrowEnd: true, length: 0 }), '-->');
  });

  it('uses x and o for cross and circle heads', () => {
    assert.equal(linkToken({ lineStyle: 'solid', arrowEnd: true, endHead: 'cross', length: 1 }), '--x');
    assert.equal(linkToken({ lineStyle: 'solid', arrowEnd: true, endHead: 'circle', length: 1 }), '--o');
    // With no end arrow the body gets the extra dash: 'x---', not 'x--'.
    assert.equal(linkToken({ lineStyle: 'solid', arrowStart: true, startHead: 'cross', length: 1 }), 'x---');
    assert.equal(linkToken({ lineStyle: 'solid', arrowStart: true, startHead: 'circle', length: 1 }), 'o---');
    assert.equal(
      linkToken({ lineStyle: 'solid', arrowStart: true, arrowEnd: true, startHead: 'circle', endHead: 'circle', length: 1 }),
      'o--o',
    );
  });

  it('draws invisible links as tildes and ignores arrows', () => {
    assert.equal(linkToken({ lineStyle: 'invisible', arrowEnd: true, length: 1 }), '~~~');
    assert.equal(linkToken({ lineStyle: 'invisible', arrowStart: true, length: 2 }), '~~~~');
    assert.equal(linkToken({ lineStyle: 'invisible', length: 3 }), '~~~~~');
  });
});

describe('markerFor', () => {
  it('is undefined when the end is off, for every head', () => {
    for (const head of ['arrow', 'cross', 'circle'] as const) {
      assert.equal(markerFor(false, head), undefined);
    }
  });

  it('maps cross and circle to the custom marker ids', () => {
    assert.equal(markerFor(true, 'cross'), 'merman-cross');
    assert.equal(markerFor(true, 'circle'), 'merman-circle');
  });

  it('builds a closed arrow marker with a default or custom colour', () => {
    assert.deepEqual(markerFor(true), { type: MarkerType.ArrowClosed, width: 14, height: 14, color: '#6b7280' });
    assert.deepEqual(markerFor(true, 'arrow', '#f00'), { type: MarkerType.ArrowClosed, width: 14, height: 14, color: '#f00' });
  });
});
