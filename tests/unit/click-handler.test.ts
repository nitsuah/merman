import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { executeClick } from '../../src/app/utils/clickHandler';
import { ClickHandler } from '../../src/app/utils/mermaidTypes';

describe('executeClick', () => {
  let originalOpen: any;

  beforeEach(() => {
    originalOpen = window.open;
    window.open = jest.fn();
  });

  afterEach(() => {
    window.open = originalOpen;
  });

  it('calls window.open with handler1.url and _blank', () => {
    const handler1: ClickHandler = { url: 'https://example.com' };
    executeClick(handler1);
    assert.deepEqual(window.open.mock.calls[0], ['https://example.com', '_blank']);
  });

  it('calls window.open with handler2.url and _blank', () => {
    const handler2: ClickHandler = { url: 'https://another.com' };
    executeClick(handler2);
    assert.deepEqual(window.open.mock.calls[0], ['https://another.com', '_blank']);
  });

  it('calls window.open with handler3.url and _blank', () => {
    const handler3: ClickHandler = { url: 'https://third.com' };
    executeClick(handler3);
    assert.deepEqual(window.open.mock.calls[0], ['https://third.com', '_blank']);
  });
});
