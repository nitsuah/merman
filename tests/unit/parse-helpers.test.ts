import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SHAPES, edgeKeys, getStylesForClasses, parseClassDefStyles, shapeDelims,
  parseMermaid,
} from '../../src/app/utils/parseMermaid';
import { serializeMermaid } from '../../src/app/utils/serializeMermaid';

describe('shapeDelims and SHAPES', () => {
  it('defaults to rect delimiters', () => {
    assert.deepEqual(shapeDelims(), ['[', ']']);
  });

  it('returns the open/close pair of every table entry', () => {
    for (const entry of SHAPES) {
      assert.deepEqual(shapeDelims(entry.shape), [entry.open, entry.close]);
    }
  });

  it('falls back to rect for an unknown shape', () => {
    assert.deepEqual(shapeDelims('nope' as never), ['[', ']']);
  });

  it('has unique shapes', () => {
    const shapes = SHAPES.map(s => s.shape);
    assert.equal(new Set(shapes).size, shapes.length);
  });

  it('lists longer openers before the shorter ones they start with', () => {
    SHAPES.forEach((early, i) => {
      for (const late of SHAPES.slice(i + 1)) {
        const strictPrefix = late.open.length > early.open.length && late.open.startsWith(early.open);
        assert.equal(strictPrefix, false, `${early.open} must not shadow ${late.open}`);
      }
    });
    assert.ok(SHAPES.findIndex(s => s.open === '(((') < SHAPES.findIndex(s => s.open === '(('));
    assert.ok(SHAPES.findIndex(s => s.open === '((') < SHAPES.findIndex(s => s.open === '('));
  });
});

describe('edgeKeys', () => {
  it('returns an empty list for no edges', () => {
    assert.deepEqual(edgeKeys([]), []);
  });

  it('numbers repeated same-direction pairs', () => {
    const edges = [
      { source: 'A', target: 'B' }, { source: 'A', target: 'B' },
      { source: 'B', target: 'A' }, { source: 'A', target: 'B' },
    ];
    assert.deepEqual(edgeKeys(edges), ['A>B#0', 'A>B#1', 'B>A#0', 'A>B#2']);
  });
});

describe('parseClassDefStyles', () => {
  it('maps fill, stroke, stroke-width and color', () => {
    assert.deepEqual(parseClassDefStyles('fill:#f9f,stroke:#333,stroke-width:4px,color:#fff'), {
      backgroundColor: '#f9f', borderColor: '#333', borderWidth: '4px', color: '#fff',
    });
  });

  it('trims a trailing semicolon', () => {
    assert.deepEqual(parseClassDefStyles('fill:#f9f;'), { backgroundColor: '#f9f' });
  });

  it('turns stroke-dasharray into a dashed border only', () => {
    assert.deepEqual(parseClassDefStyles('stroke-dasharray:5 5'), { borderStyle: 'dashed' });
  });

  it('does not split commas inside parentheses', () => {
    assert.deepEqual(parseClassDefStyles('fill:rgb(1,2,3),color:#fff'), {
      backgroundColor: 'rgb(1,2,3)', color: '#fff',
    });
  });

  it('does not split commas inside nested CSS functions', () => {
    assert.deepEqual(parseClassDefStyles('fill:var(--node-fill, rgb(1, 2, 3)),stroke:#333'), {
      backgroundColor: 'var(--node-fill, rgb(1, 2, 3))', borderColor: '#333',
    });
  });

  it('ignores unknown keys, parts without a colon, and empty input', () => {
    assert.deepEqual(parseClassDefStyles('opacity:0.5,junk,fill:red'), { backgroundColor: 'red' });
    assert.deepEqual(parseClassDefStyles(''), {});
  });
});

describe('getStylesForClasses', () => {
  const defs = [
    { name: 'a', rawStyles: 'fill:red,color:#111' },
    { name: 'b', rawStyles: 'fill:blue' },
  ];

  it('lets later classes override earlier ones', () => {
    assert.deepEqual(getStylesForClasses(['a', 'b'], defs), { backgroundColor: 'blue', color: '#111' });
  });

  it('lets inline styles override classes', () => {
    assert.deepEqual(getStylesForClasses(['a', 'b'], defs, 'fill:green'), {
      backgroundColor: 'green', color: '#111',
    });
  });

  it('skips unknown class names', () => {
    assert.deepEqual(getStylesForClasses(['zzz', 'b'], defs), { backgroundColor: 'blue' });
  });

  it('returns an empty object with no classes and no inline style', () => {
    assert.deepEqual(getStylesForClasses([], defs), {});
  });
});

// Source anchors are layout bookkeeping; these tests check the parsed values.
const withoutAnchors = (c: { targetId: string; url: string; tooltip?: string }) =>
  ({ targetId: c.targetId, url: c.url, tooltip: c.tooltip });

describe('click handlers', () => {
  it('parseMermaid parses click with url only', () => {
    const diagram = parseMermaid('flowchart LR\n A\n click A "http://example.com"');
    assert.deepEqual(diagram.clickHandlers?.map(withoutAnchors), [{ targetId: 'A', url: 'http://example.com', tooltip: undefined }]);
  });

  it('parseMermaid parses click with url and tooltip', () => {
    const diagram = parseMermaid('flowchart LR\n A\n click A "http://example.com" "Go to example"');
    assert.deepEqual(diagram.clickHandlers?.map(withoutAnchors), [{ targetId: 'A', url: 'http://example.com', tooltip: 'Go to example' }]);
  });

  it('serializeMermaid outputs click with url only', () => {
    const diagram = parseMermaid('flowchart LR\n A\n click A "http://example.com"');
    assert.ok(diagram.clickHandlers?.length === 1, 'click parsed into clickHandlers');
    assert.ok(!diagram.passthrough?.some(p => p.text === 'click A "http://example.com"'), 'click not in passthrough');
    const output = serializeMermaid(diagram);
    assert.ok(output.includes('click A "http://example.com"'));
    const reparsed = parseMermaid(output);
    assert.deepEqual(reparsed.clickHandlers?.map(withoutAnchors), diagram.clickHandlers?.map(withoutAnchors));
  });

  it('serializeMermaid outputs click with url and tooltip', () => {
    const diagram = parseMermaid('flowchart LR\n A\n click A "http://example.com" "Go to example"');
    assert.ok(diagram.clickHandlers?.length === 1, 'click parsed into clickHandlers');
    assert.ok(!diagram.passthrough?.some(p => p.text.includes('click A "http://example.com"')), 'click not in passthrough');
    const output = serializeMermaid(diagram);
    assert.ok(output.includes('click A "http://example.com" "Go to example"'));
    const reparsed = parseMermaid(output);
    assert.deepEqual(reparsed.clickHandlers?.map(withoutAnchors), diagram.clickHandlers?.map(withoutAnchors));
  });

  it('round-trips multiple click handlers', () => {
    const diagram = parseMermaid('flowchart LR\n A --> B\n click A "http://a.com" "A tooltip"\n click B "http://b.com"');
    assert.deepEqual(diagram.clickHandlers?.map(withoutAnchors), [
      { targetId: 'A', url: 'http://a.com', tooltip: 'A tooltip' },
      { targetId: 'B', url: 'http://b.com', tooltip: undefined },
    ]);
    const output = serializeMermaid(diagram);
    const reparsed = parseMermaid(output);
    assert.deepEqual(reparsed.clickHandlers?.map(withoutAnchors), diagram.clickHandlers?.map(withoutAnchors));
  });

  it('unparsable click goes to passthrough', () => {
    const diagram = parseMermaid('flowchart LR\n A\n click A myCallback');
    assert.deepEqual(diagram.clickHandlers, undefined);
    assert.ok(diagram.passthrough?.some(p => p.text === 'click A myCallback'));
  });

  it('click after subgraph serializes after subgraph end', () => {
    const diagram = parseMermaid('flowchart LR\n subgraph G\n   A\n end\n click A "http://x"');
    const output = serializeMermaid(diagram);
    const clickLine = output.split('\n').find(l => l.trim().startsWith('click'));
    assert.ok(clickLine, 'click line missing');
    assert.ok(output.indexOf('end') < output.indexOf(clickLine!.trim()));
  });
});
