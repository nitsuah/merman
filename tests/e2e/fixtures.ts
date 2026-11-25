// Shared helpers for the e2e checks. Every test gets a page that blocks
// outside requests and fails on console errors/warnings or page errors.
import { test as base, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

export { expect };

export const fixture = (name: string) => readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8');

export const test = base.extend<{ problems: string[] }>({
  problems: [async ({ page }, use) => {
    const problems: string[] = [];
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => { problems.push(`outside request: ${r.request().url()}`); return r.abort(); });
    page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
    page.on('console', m => {
      if ((m.type() === 'error' || m.type() === 'warning') && !/React DevTools/.test(m.text())) problems.push(`console.${m.type()}: ${m.text()}`);
    });
    await use(problems);
    expect(problems, 'no outside requests, console errors or page errors').toEqual([]);
  }, { auto: true }],
});

export const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64url');

/** Open merman on a diagram from a share link and wait for it to settle. */
export async function open(page: Page, source?: string) {
  await page.goto(source === undefined ? '/' : `/#mmd=${b64url(source)}`);
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
  await page.waitForTimeout(600);
}

export async function showSource(page: Page) {
  const ta = page.getByTestId('source');
  if (!(await ta.isVisible().catch(() => false))) await page.getByTestId('toggle-source').click();
  await expect(ta).toBeVisible();
  return ta;
}

export async function source(page: Page) {
  return (await showSource(page)).inputValue();
}

/** Replace the source text and wait for the debounced apply. */
export async function setSource(page: Page, text: string) {
  await (await showSource(page)).fill(text);
  await page.waitForTimeout(1300);
}

export const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);

export async function edgeId(page: Page, s: string, t: string) {
  return page.evaluate(([s, t]) => {
    const el = Array.from(document.querySelectorAll('.react-flow__edge')).find(e => (e.getAttribute('aria-label') ?? '') === `Edge from ${s} to ${t}`);
    return el?.getAttribute('data-id') ?? null;
  }, [s, t] as const);
}

/** Screen point at a fraction of an edge's path. */
export async function edgePoint(page: Page, id: string, frac = 0.3) {
  return page.evaluate(([id, frac]) => {
    const path = document.querySelector(`.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`) as SVGPathElement;
    const L = path.getTotalLength(); const pt = path.getPointAtLength(L * (frac as number));
    const m = path.getScreenCTM()!; return { x: pt.x * m.a + m.e, y: pt.y * m.d + m.f };
  }, [id, frac] as const);
}

export async function clickEdge(page: Page, id: string, button: 'left' | 'right' = 'left', frac = 0.3) {
  const p = await edgePoint(page, id, frac);
  await page.mouse.click(p.x, p.y, { button });
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 10) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
  await page.waitForTimeout(500);
}

/** Click an empty spot of the canvas so keyboard shortcuts go to the editor. */
export const focusPane = (page: Page) => page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } });

export const layoutOf = (src: string) => JSON.parse(/%% merman:layout (\{.*\})/.exec(src)?.[1] ?? '{}');
