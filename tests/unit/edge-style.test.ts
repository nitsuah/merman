import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  edgeVisual, estimateNodeSize, parseLinkStyle, rankdir, setLinkStyleProp,
} from '../../src/app/utils/diagramToFlow';

describe('parseLinkStyle', () => {
  it('parses supported properties and trims trailing semicolons', () => {
    assert.deepEqual(parseLinkStyle('stroke:#f00,stroke-width:3px,stroke-dasharray:5 5;'), {
      stroke: '#f00', strokeWidth: 3, strokeDasharray: '5 5',
    });
    assert.deepEqual(parseLinkStyle('stroke:rgb(1,2,3)'), { stroke: 'rgb(1,2,3)' });
    assert.deepEqual(parseLinkStyle('stroke-width:0,stroke-width:abc'), {});
    assert.deepEqual(parseLinkStyle(undefined), {});
    assert.deepEqual(parseLinkStyle(''), {});
  });
});

describe('setLinkStyleProp', () => {
  it('adds or replaces a property without duplicating it', () => {
    assert.equal(setLinkStyleProp(undefined, 'stroke', '#0f0'), 'stroke:#0f0');
    assert.equal(setLinkStyleProp('stroke:#f00,stroke-width:2px', 'stroke', '#0f0'),
      'stroke:#0f0,stroke-width:2px');
  });
  it('removes a property and returns undefined when none remain', () => {
    assert.equal(setLinkStyleProp('stroke:#f00,stroke-width:2px', 'stroke', undefined), 'stroke-width:2px');
    assert.equal(setLinkStyleProp('stroke:#f00', 'stroke', undefined), undefined);
  });
});

describe('edgeVisual', () => {
  it('uses defaults for solid, thick, and dotted edges', () => {
    assert.deepEqual(edgeVisual('solid'), { stroke: '#6b7280', strokeWidth: 1.5, strokeDasharray: undefined });
    assert.equal(edgeVisual('thick').strokeWidth, 3);
    assert.equal(edgeVisual('dotted').strokeDasharray, '6 4');
  });
  it('uses the invisible guide style and applies inline overrides over defaults', () => {
    assert.deepEqual(edgeVisual('invisible'), {
      stroke: '#9ca3af', strokeWidth: 1, strokeDasharray: '2 5', opacity: 0.55,
    });
    assert.deepEqual(edgeVisual('solid', 'stroke:#f00', 'stroke:#0f0,stroke-width:2px'), {
      stroke: '#f00', strokeWidth: 2, strokeDasharray: undefined,
    });
  });
});

describe('estimateNodeSize and rankdir', () => {
  it('estimates minimum, diamond, circle, and multiline dimensions', () => {
    const rect = estimateNodeSize('hello');
    const diamond = estimateNodeSize('hello', 'diamond');
    const circle = estimateNodeSize('hello', 'circle');
    assert.ok(rect.w >= 110);
    assert.equal(diamond.w - rect.w, 40);
    assert.equal(diamond.h - rect.h, 30);
    assert.equal(circle.w, circle.h);
    assert.ok(estimateNodeSize('a<br/>b').h > estimateNodeSize('a').h);
  });
  it('normalizes TD and defaults missing direction to TB', () => {
    assert.equal(rankdir('TD'), 'TB');
    assert.equal(rankdir('LR'), 'LR');
    assert.equal(rankdir(undefined), 'TB');
  });
});
