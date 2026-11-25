// Fixture for the nightly journeys: the production build served by
// `vite preview` (see playwright.journeys.config.ts). Each journey opens its
// diagram from a `#mmd=` share link, so nothing depends on saved state.
import type { Page } from '@playwright/test';
import { test as base, expect } from '@playwright/test';

export { expect };
export { step } from './journey';

export const test = base.extend({
  page: async ({ page }, use) => {
    // The app is self-contained; block anything else so a third party can't change a render.
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
    await use(page);
  },
});

/** Open merman on a diagram, the way a share link does. */
export async function openDiagram(page: Page, source: string) {
  const hash = Buffer.from(source, 'utf8').toString('base64url');
  await page.goto(`/#mmd=${hash}`);
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
  await fitView(page);
}

/** Frame the whole diagram (the toolbar "Fit view" button) so screenshots show all of it. */
export async function fitView(page: Page) {
  await page.getByRole('button', { name: 'Fit view (F)' }).click();
  await page.waitForTimeout(400);
}

export const node = (page: Page, label: string) =>
  page.locator('.react-flow__node').filter({ hasText: label });

/** Collect uncaught page errors; the journey asserts the list is empty at the end. */
export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`${e.message}\n${e.stack ?? ''}`));
  return errors;
}

export const SAMPLE = `flowchart LR
    subgraph APP["App"]
        direction TB
        ui["Editor"]
        store["Source"]
    end
    ui --> store
    store -.->|share link| out(["Export"])
`;
