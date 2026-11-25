// v4: edge routing, short-edge reconnect anchors, `~~~` and `linkStyle` editing.
import { test, expect, open, source, node, edgeId, clickEdge, focusPane } from './fixtures';
import type { Page } from '@playwright/test';

const routeOf = (page: Page, id: string) => page.locator(`.react-flow__edge[data-id="${id}"] g[data-route]`).getAttribute('data-route');

/** Screen-space samples of an edge path. */
const pathSamples = (page: Page, id: string) => page.evaluate((id) => {
  const path = document.querySelector(`.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`) as SVGPathElement;
  const L = path.getTotalLength(), m = path.getScreenCTM()!;
  return Array.from({ length: 60 }, (_, i) => { const p = path.getPointAtLength((L * i) / 59); return { x: p.x * m.a + m.e, y: p.y * m.d + m.f }; });
}, id);

const ROUTED = 'flowchart LR\n  A --> C\n  B\n%% merman:layout {"n":{"A":[0,0],"B":[300,0],"C":[600,0]}}\n';

test('an edge blocked by a node is routed around it; the mode toggle cycles', async ({ page }) => {
  await open(page, ROUTED);
  const id = (await edgeId(page, 'A', 'C'))!;
  await expect.poll(() => routeOf(page, id)).toBe('orthogonal');
  const b = (await node(page, 'B').boundingBox())!;
  const pts = await pathSamples(page, id);
  const hits = pts.filter(p => p.x > b.x && p.x < b.x + b.width && p.y > b.y && p.y < b.y + b.height);
  expect(hits, 'routed path stays out of node B').toEqual([]);

  // routed path is what gets exported
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-svg').click()]);
  const svg = await (await import('node:fs/promises')).readFile((await dl.path())!, 'utf8');
  expect(svg).toMatch(/<path d="M[^"]* Q/);

  // smart -> orthogonal -> curved -> smart, remembered across reloads
  await page.getByTestId('route-mode').click();
  await expect(page.getByTestId('route-mode')).toHaveAttribute('title', /orthogonal/);
  await page.getByTestId('route-mode').click();
  await expect(page.getByTestId('route-mode')).toHaveAttribute('title', /plain curves/);
  await expect.poll(() => routeOf(page, id)).toBe('bezier');
  await page.reload();
  await expect(node(page, 'A')).toBeVisible();
  await expect.poll(() => routeOf(page, id)).toBe('bezier');
  await focusPane(page);
  await page.keyboard.press('e');
  await expect.poll(() => routeOf(page, id)).toBe('orthogonal');

  // moving the blocker out of the way brings the curve back (smart mode); manual handles are kept
  const bb = (await node(page, 'B').boundingBox())!;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + 300, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => routeOf(page, id)).toBe('bezier');
  expect(await source(page)).toContain('A --> C');
});

test('routing keeps manual handles and layout persistence', async ({ page }) => {
  const src = 'flowchart LR\n  A --> C\n  B\n%% merman:layout {"n":{"A":[0,0],"B":[300,0],"C":[600,0]},"e":{"A>C#0":["b","b"]}}\n';
  await open(page, src);
  const id = (await edgeId(page, 'A', 'C'))!;
  // bottom -> bottom curves under B, so smart mode keeps the bezier; orthogonal mode routes it
  await expect.poll(() => routeOf(page, id)).toBe('bezier');
  await page.getByTestId('route-mode').click();
  await expect.poll(() => routeOf(page, id)).toBe('orthogonal');
  const s = await source(page);
  expect(s).toContain('"e":{"A>C#0":["b","b"]}');
  expect(s).toContain('"B":[300,0]');
  // the route leaves A downwards and enters C from below
  const pts = await pathSamples(page, id);
  const a = (await node(page, 'A').boundingBox())!, c = (await node(page, 'C').boundingBox())!;
  expect(pts[2].y).toBeGreaterThan(a.y + a.height - 1);
  expect(pts[pts.length - 3].y).toBeGreaterThan(c.y + c.height - 1);
});

test('short edges: both reconnect anchors stay separate and usable', async ({ page }) => {
  const src = 'flowchart LR\n  A --> B\n  C\n%% merman:layout {"n":{"A":[0,0],"B":[150,0],"C":[60,220]}}\n';
  await open(page, src);
  const id = (await edgeId(page, 'A', 'B'))!;
  await clickEdge(page, id, 'left', 0.5);
  const anchors = await page.evaluate((id) => Array.from(document.querySelectorAll(`.react-flow__edge[data-id="${id}"] .react-flow__edgeupdater`)).map(c => {
    const r = c.getBoundingClientRect(); return { cls: c.getAttribute('class'), x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 };
  }), id);
  expect(anchors).toHaveLength(2);
  const [s, t] = anchors;
  expect(Math.hypot(s.x - t.x, s.y - t.y), JSON.stringify(anchors)).toBeGreaterThanOrEqual(s.r + t.r - 0.5);
  expect(await page.locator(`.react-flow__edge[data-id="${id}"]`).getAttribute('data-short')).not.toBeNull();

  // drag the *source* anchor onto C: A --> B becomes C --> B
  const src0 = anchors.find(a => a.cls?.includes('source'))!;
  const cb = (await node(page, 'C').boundingBox())!;
  await page.mouse.move(src0.x, src0.y);
  await page.mouse.down();
  await page.mouse.move(cb.x + cb.width / 2, cb.y + 6, { steps: 15 });
  await page.mouse.up();
  await expect.poll(() => source(page)).toContain('C --> B');
  expect(await source(page)).not.toContain('A --> B');
});

test('~~~ links and linkStyle are edited, not passed through', async ({ page }) => {
  await open(page, 'flowchart LR\n  A --> B\n  B ~~~ C\n  C --> D\n  linkStyle 0 stroke:#ef4444\n');
  await expect(page.getByTestId('unknown-badge')).toHaveCount(0);
  const ab = (await edgeId(page, 'A', 'B'))!, bc = (await edgeId(page, 'B', 'C'))!, cd = (await edgeId(page, 'C', 'D'))!;
  await expect(page.locator(`.react-flow__edge[data-id="${ab}"] path.react-flow__edge-path`)).toHaveCSS('stroke', 'rgb(239, 68, 68)');
  expect(await page.locator(`.react-flow__edge[data-id="${bc}"] path.react-flow__edge-path`).getAttribute('marker-end')).toBeNull();

  // colour C --> D from the menu: written as linkStyle 2
  await clickEdge(page, cd, 'right', 0.5);
  await page.getByText('blue', { exact: true }).click();
  await expect.poll(() => source(page)).toContain('linkStyle 2 stroke:#3b82f6');
  expect(await source(page)).toContain('linkStyle 0 stroke:#ef4444');

  // make the invisible link visible, then invisible again
  await clickEdge(page, bc, 'right', 0.5);
  await page.getByText('-->', { exact: true }).click();
  await expect.poll(() => source(page)).toContain('B --> C');
  await clickEdge(page, bc, 'right', 0.5);
  await page.getByText('~~~', { exact: true }).click();
  await expect.poll(() => source(page)).toContain('B ~~~ C');

  // deleting A --> B re-indexes the remaining styles
  await clickEdge(page, ab, 'left', 0.5);
  await page.keyboard.press('Delete');
  await expect.poll(() => source(page)).toContain('linkStyle 1 stroke:#3b82f6');
  expect(await source(page)).not.toContain('#ef4444');

  // export: the invisible link is not drawn, the blue one is
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-svg').click()]);
  const svg = await (await import('node:fs/promises')).readFile((await dl.path())!, 'utf8');
  expect((svg.match(/<path d="M[^"]*" fill="none"/g) ?? []).length).toBe(1);
  expect(svg).toContain('stroke="#3b82f6"');
});
