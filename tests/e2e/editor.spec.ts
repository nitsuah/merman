// Editor behaviour end to end (moved from the ad-hoc v2/v3 browser scripts).
import { test, expect, fixture, open, showSource, source, setSource, node, edgeId, clickEdge, drag, focusPane, layoutOf } from './fixtures';

const appMap = fixture('app-map.mmd');

test('default diagram: nodes, title, legend, handles, help and snap', async ({ page }) => {
  await open(page);
  await expect(page.locator('.react-flow__node')).toHaveCount(18);
  await expect(page.locator('.react-flow__edge')).toHaveCount(9);
  await expect(page.getByTestId('title')).toHaveText('Infrastructure Overview');
  await expect(page.getByTestId('legend')).toHaveText('RunningCoreSiblingBrokenMissing');
  const handles = await page.evaluate(() => Array.from(document.querySelectorAll('.react-flow__node-serviceNode')).map(n => n.querySelectorAll('.react-flow__handle').length));
  expect(handles.every(h => h === 4), `handles per node: ${handles}`).toBe(true);
  const groupHandles = await page.evaluate(() => Array.from(document.querySelectorAll('.react-flow__node-subgraphNode')).map(n => n.querySelectorAll('.react-flow__handle').length));
  expect(groupHandles.every(h => h >= 4)).toBe(true);

  await page.getByTestId('help-toggle').click();
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await expect(page.getByTestId('help-panel')).toContainText('Cycle edge routing');
  await page.keyboard.press('Escape');
  await page.getByTestId('snap-toggle').click();
  await expect(page.getByTestId('snap-toggle')).toHaveCSS('background-color', 'rgb(99, 102, 241)');
});

test('dragging a node writes the layout comment and survives a reload', async ({ page }) => {
  await open(page);
  const n = node(page, 'Overseer');
  const b = (await n.boundingBox())!;
  await drag(page, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, { x: b.x + b.width / 2 + 120, y: b.y + b.height / 2 + 60 }, 8);
  expect(await source(page)).toContain('%% merman:layout');
  const moved = await n.evaluate(el => (el as HTMLElement).style.transform);
  await page.reload();
  await expect(n).toBeVisible();
  await page.waitForTimeout(800);
  expect(await n.evaluate(el => (el as HTMLElement).style.transform)).toBe(moved);
});

test('app map: round trip, reverse, arrow types, reconnect, connect, label edit', async ({ page }) => {
  await open(page, appMap);
  await expect(page.locator('.react-flow__node-serviceNode')).toHaveCount(17);
  await expect(page.locator('.react-flow__node-subgraphNode')).toHaveCount(6);
  await expect(page.locator('.react-flow__edge')).toHaveCount(6);
  const src0 = await source(page);
  for (const id of ['nitsuah_io', 'farm3j', 'vhs', 'motor_pool', 'stash']) expect(src0).toContain(id);

  // reverse with R, cycle type with T
  await clickEdge(page, (await edgeId(page, 'vhs', 'motor_pool'))!);
  await page.keyboard.press('r');
  await expect.poll(() => source(page)).toContain('motor_pool -->|vision LLaVA| vhs');
  await page.keyboard.press('t');
  await expect.poll(() => source(page)).toContain('motor_pool -.->|vision LLaVA| vhs');

  // context menu arrow type
  await clickEdge(page, (await edgeId(page, 'motor_pool', 'vhs'))!, 'right');
  await page.getByText('==>', { exact: true }).click();
  await expect.poll(() => source(page)).toContain('motor_pool ==>|vision LLaVA| vhs');

  // reconnect the target end of kryptos --> kryptos_api onto farm3j
  const kid = (await edgeId(page, 'kryptos', 'kryptos_api'))!;
  await clickEdge(page, kid);
  const ab = (await page.locator(`.react-flow__edge[data-id="${kid}"] .react-flow__edgeupdater-target`).boundingBox())!;
  const tgt = (await page.locator('.react-flow__node[data-id="farm3j"] .react-flow__handle-top').boundingBox())!;
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
  await page.mouse.down();
  await page.mouse.move(tgt.x + tgt.width / 2 + 8, tgt.y + tgt.height / 2 + 6, { steps: 15 });
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => document.querySelectorAll('.react-flow__handle.connectingto, .react-flow__handle.valid').length), 'snap highlight').toBeGreaterThan(0);
  await page.mouse.up();
  await expect.poll(() => source(page)).toContain('kryptos --> farm3j');
  expect(await source(page)).not.toContain('kryptos --> kryptos_api');

  // new connection by dragging from a handle onto a node
  const h1 = (await page.locator('.react-flow__node[data-id="bb_mcp"] .react-flow__handle-right').boundingBox())!;
  const n2 = (await node(page, 'stash').boundingBox())!;
  await drag(page, { x: h1.x + h1.width / 2, y: h1.y + h1.height / 2 }, { x: n2.x + n2.width / 2, y: n2.y + 4 }, 15);
  await expect.poll(() => source(page)).toContain('bb_mcp --> stash');

  // inline edge label edit
  await page.locator('.merman-edge-label', { hasText: 'vision optional' }).dblclick();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('vision (opt)');
  await page.keyboard.press('Enter');
  await expect.poll(() => source(page)).toContain('|vision (opt)|');
});

test('direction toggle transposes the manual layout; undo and redo', async ({ page }) => {
  await open(page, appMap);
  // a manual layout to transpose: nudge one node
  const v = (await node(page, 'stash').boundingBox())!;
  await drag(page, { x: v.x + v.width / 2, y: v.y + v.height / 2 }, { x: v.x + v.width / 2, y: v.y + v.height / 2 + 10 }, 4);
  const before = layoutOf(await source(page));
  await page.getByTestId('dir-TB').click();
  await page.waitForTimeout(900);
  const s = await source(page);
  expect(s).toMatch(/flowchart TB/);
  const after = layoutOf(s);
  const [bv, bn, av, an] = [before.n?.vigil, before.n?.nitsuah_io, after.n?.vigil, after.n?.nitsuah_io];
  expect(bv && bn && av && an, JSON.stringify({ bv, bn, av, an })).toBeTruthy();
  expect(bn[0] - bv[0]).toBeGreaterThan(20);
  expect(an[1] - av[1]).toBeGreaterThan(20);
  expect(Math.abs(an[0] - av[0])).toBeLessThan(5);

  await focusPane(page);
  await page.keyboard.press('Control+z');
  await expect.poll(() => source(page)).toMatch(/flowchart LR/);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => source(page)).toMatch(/flowchart TB/);
});

test('source edits re-render, unknown lines are flagged, multi-select align', async ({ page }) => {
  await open(page, appMap);
  await setSource(page, appMap + '\n  newbie((New))\n  bb_mcp --> newbie\n  A --z B\n');
  await expect(page.locator('.react-flow__node[data-id="newbie"] [data-shape="circle"]')).toBeVisible();
  await expect(page.getByTestId('unknown-badge')).toContainText('1 line not understood');

  await node(page, 'vigil').click();
  await node(page, 'fire').click({ modifiers: ['Control'] });
  await expect(page.getByTestId('align-bar')).toBeVisible();
  await page.getByTitle('Align top').click();
  await page.waitForTimeout(400);
  const ys = await page.evaluate(() => ['vigil', 'fire'].map(id => Math.round(document.querySelector(`.react-flow__node[data-id="${id}"]`)!.getBoundingClientRect().top)));
  expect(Math.abs(ys[0] - ys[1])).toBeLessThanOrEqual(1);
});

test('--x / --o markers and long links survive a visual edit', async ({ page }) => {
  await open(page, 'flowchart LR\n  A --x B\n  B --o C\n  C ---> D\n');
  const mk = await page.evaluate(() => Array.from(document.querySelectorAll('.react-flow__edge-path')).map(p => p.getAttribute('marker-end') ?? ''));
  expect(mk.some(m => m.includes('merman-cross')) && mk.some(m => m.includes('merman-circle')), JSON.stringify(mk)).toBe(true);
  const d = (await node(page, 'D').boundingBox())!;
  await drag(page, { x: d.x + 20, y: d.y + 10 }, { x: d.x + 60, y: d.y + 80 }, 6);
  const s = await source(page);
  expect(s).toContain('A --x B');
  expect(s).toContain('B --o C');
  expect(s).toContain('C ---> D');
});

test('comments and unknown lines keep their place through a visual edit', async ({ page }) => {
  await open(page, 'flowchart LR\n  %% top note\n  A --> B\n  %% note after A-B\n  B --> C\n  mystery ~~~ statement ~~~\n');
  const c = (await node(page, 'C').boundingBox())!;
  await drag(page, { x: c.x + 20, y: c.y + 10 }, { x: c.x + 40, y: c.y + 120 }, 6);
  const lines = (await source(page)).split('\n').map(l => l.trim());
  const idx = (t: string) => lines.indexOf(t);
  expect(idx('%% note after A-B')).toBe(idx('A --> B') + 1);
  expect(idx('mystery ~~~ statement ~~~')).toBe(idx('B --> C') + 1);
  expect(idx('%% top note')).toBe(idx('flowchart LR') + 1);
});

test('a typing session is one undo step', async ({ page }) => {
  await open(page, 'flowchart LR\n  A --> B\n');
  const base = await source(page);
  const ta = await showSource(page);
  await ta.click();
  await page.keyboard.press('Control+End');
  for (const l of ['D --> E', 'E --> F', 'F --> G']) { await page.keyboard.type(`\n  ${l}`, { delay: 20 }); await page.waitForTimeout(900); }
  expect(await source(page)).toContain('F --> G');
  await focusPane(page);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await source(page)).trim()).toBe(base.trim());
});

test('SVG / PNG export covers the whole diagram while zoomed in', async ({ page }) => {
  await open(page, appMap);
  await focusPane(page);
  for (let i = 0; i < 3; i++) await page.locator('.react-flow__controls-zoomin').click();
  await page.waitForTimeout(400);
  const [svgDl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-svg').click()]);
  const svg = await (await import('node:fs/promises')).readFile((await svgDl.path())!, 'utf8');
  for (const l of ['nitsuah-io', 'farm-3j', 'bb-mcp', 'vhs (home)', 'stash', 'kryptos backend']) expect(svg).toContain(l);
  expect(svg.length).toBeLessThan(60_000);
  const [pngDl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-png').click()]);
  const png = await (await import('node:fs/promises')).readFile((await pngDl.path())!);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.length).toBeGreaterThan(10_000);
});
