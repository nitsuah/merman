import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { executeClick } from '../../src/app/utils/clickHandler';
import { ClickHandler } from '../../src/app/utils/mermaidTypes';

describe('executeClick', () => {
  it('calls window.open with handler1.url and _blank', () => {
    const handler1: ClickHandler = { url: 'https://example.com' };
    executeClick(handler1);
    expect(window.open).toHaveBeenCalledWith('https://example.com', '_blank');
  });

  it('calls window.open with handler2.url and _blank', () => {
    const handler2: ClickHandler = { url: 'https://another.com' };
    executeClick(handler2);
    expect(window.open).toHaveBeenCalledWith('https://another.com', '_blank');
  });

  it('calls window.open with handler3.url and _blank', () => {
    const handler3: ClickHandler = { url: 'https://third.com' };
    executeClick(handler3);
    expect(window.open).toHaveBeenCalledWith('https://third.com', '_blank');
  });
});
