import { executeClick } from '../src/app/utils/clickHandler';

describe('executeClick', () => {
  test('opens URL in new tab with handler1.url', () => {
    const handler1 = { url: 'https://example.com' };
    executeClick(handler1);
    expect(window.open).toHaveBeenCalledWith('https://example.com', '_blank');
  });

  test('opens URL in new tab with handler2.url', () => {
    const handler2 = { url: 'https://another-example.com' };
    executeClick(handler2);
    expect(window.open).toHaveBeenCalledWith('https://another-example.com', '_blank');
  });

  test('opens URL in new tab with handler3.url', () => {
    const handler3 = { url: 'https://third-example.com' };
    executeClick(handler3);
    expect(window.open).toHaveBeenCalledWith('https://third-example.com', '_blank');
  });
});