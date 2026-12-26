import type { ClickHandler } from './mermaidTypes';

export function executeClick(handler: ClickHandler): void {
  // Open the URL in a new browser tab
  if (handler?.url) {
    window.open(handler.url, '_blank');
  }
}