import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseMermaid, type DiagramLayout } from '../../src/app/utils/parseMermaid';
import { retargetLayout } from '../../src/app/utils/retargetLayout';

function stacked(layout?: DiagramLayout) {
  const d = parseMermaid('flowchart TD\n  A --> B');
  d.layout = layout;
  return d;
}

const STACK: DiagramLayout = { n: { A: [0, 0], B: [0, 100] } };

function grouped(layout: DiagramLayout) {
  const d = parseMermaid('flowchart TD\n  subgraph G\n    A\n  end\n  B');
  d.layout = layout;
  return d;
}

describe('retargetLayout', () => {
  it('returns undefined without a layout or with an empty one', () => {
    assert.equal(retargetLayout(stacked(), 'LR'), undefined);
    assert.equal(retargetLayout(stacked({ n: {} }), 'LR'), undefined);
    assert.equal(retargetLayout(stacked({}), 'LR'), undefined);
  });

  it('returns the same layout object when the flow does not change (TD is TB)', () => {
    const d = stacked(STACK);
    assert.equal(retargetLayout(d, 'TB'), d.layout);
  });

  it('lays a vertical stack out along x when going TB to LR', () => {
    const out = retargetLayout(stacked(STACK), 'LR');
    assert.ok(out?.n);
    assert.ok(out.n.B[0] > out.n.A[0]);
    assert.equal(out.n.B[1], out.n.A[1]);
  });

  it('mirrors the rank axis when going TB to BT', () => {
    const out = retargetLayout(stacked(STACK), 'BT');
    assert.ok(out?.n);
    assert.ok(out.n.B[1] < out.n.A[1]);
    assert.equal(out.n.A[0], out.n.B[0]);
  });

  it('keeps the relative positions on a TB to LR to TB round trip', () => {
    const lr = parseMermaid('flowchart LR\n  A --> B');
    lr.layout = retargetLayout(stacked(STACK), 'LR');
    const back = retargetLayout(lr, 'TB');
    assert.ok(back?.n);
    // Positions are re-anchored to the top-left of the content, so compare the gap.
    assert.equal(back.n.A[0], back.n.B[0]);
    assert.equal(back.n.B[1] - back.n.A[1], 100);
  });

  it('swaps group sizes when the axis changes and keeps them for BT', () => {
    const layout: DiagramLayout = { n: { G: [0, 0], A: [40, 72], B: [0, 700] }, s: { G: [600, 500] } };
    assert.deepEqual(retargetLayout(grouped(layout), 'LR')?.s?.G, [500, 600]);
    assert.deepEqual(retargetLayout(grouped(layout), 'BT')?.s?.G, [600, 500]);
  });

  it('keeps every input node id and invents none', () => {
    const layout: DiagramLayout = { n: { A: [0, 0] } }; // B has no saved position
    const out = retargetLayout(stacked(layout), 'LR');
    assert.deepEqual(Object.keys(out?.n ?? {}), ['A']);
    const both = retargetLayout(stacked(STACK), 'LR');
    assert.deepEqual(Object.keys(both?.n ?? {}).sort(), ['A', 'B']);
  });
});
