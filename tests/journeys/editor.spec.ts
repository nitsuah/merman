import { test, expect, step, openDiagram, fitView, node, trackPageErrors, SAMPLE } from './merman';

test('author edits the source and the canvas follows', { tag: ['@feature:visual-editor', '@feature:source-sync'] }, async ({ page }) => {
  const errors = trackPageErrors(page);

  await step(
    page,
    'open a diagram from a share link',
    async () => {
      await openDiagram(page, SAMPLE);
      await expect(node(page, 'Editor')).toBeVisible();
      await expect(node(page, 'Export')).toBeVisible();
    },
    { docs: 'visual-editor', screenshot: false }
  );

  await step(
    page,
    'add a node in the source and apply it',
    async () => {
      await page.getByTestId('toggle-source').click();
      const src = page.getByTestId('source');
      await expect(src).toHaveValue(/flowchart LR/);
      await src.fill(SAMPLE + '    out --> extra["Extra step"]\n');
      await page.getByTestId('apply').click();
      await expect(node(page, 'Extra step')).toBeVisible();
      await fitView(page);
    },
    { docs: 'source-sync', screenshot: false }
  );

  await step(
    page,
    'undo takes the node away again',
    async () => {
      await page.getByTestId('undo').click();
      await expect(node(page, 'Extra step')).toHaveCount(0);
      await expect(page.getByTestId('source')).not.toHaveValue(/Extra step/);
      await page.getByTestId('redo').click();
      await expect(node(page, 'Extra step')).toBeVisible();
    },
    { screenshot: false }
  );

  expect(errors, 'uncaught page errors').toEqual([]);
});

test('author flips direction and switches theme', { tag: ['@feature:visual-editor', '@feature:themes'] }, async ({ page }) => {
  const errors = trackPageErrors(page);
  await openDiagram(page, SAMPLE);

  await step(
    page,
    'change the direction to top-down',
    async () => {
      await page.getByTestId('dir-TB').click();
      await page.getByTestId('toggle-source').click();
      await expect(page.getByTestId('source')).toHaveValue(/flowchart TB/);
      await expect(node(page, 'Editor')).toBeVisible();
    },
    { screenshot: false }
  );

  await step(
    page,
    'switch to dark mode and keep it after a reload',
    async () => {
      await page.getByRole('button', { name: 'Switch to dark mode' }).click();
      await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
    },
    { docs: 'themes', screenshot: false }
  );

  expect(errors, 'uncaught page errors').toEqual([]);
});

test('author exports the diagram and sees what merman could not draw', { tag: ['@feature:export', '@feature:lossless-source'] }, async ({ page }) => {
  const errors = trackPageErrors(page);
  await openDiagram(page, SAMPLE + '    this line is not mermaid ~~~\n');

  await step(
    page,
    'the unknown line is flagged, not dropped',
    async () => {
      const badge = page.getByTestId('unknown-badge');
      await expect(badge).toContainText('1 line not understood');
      await page.getByTestId('toggle-source').click();
      await expect(page.getByTestId('source')).toHaveValue(/this line is not mermaid ~~~/);
    },
    { docs: 'lossless-source', screenshot: false }
  );

  await step(
    page,
    'export SVG and PNG',
    async () => {
      const [svg] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-svg').click()]);
      expect(svg.suggestedFilename()).toMatch(/\.svg$/);
      const svgText = await (await import('node:fs/promises')).readFile((await svg.path())!, 'utf8');
      expect(svgText).toContain('<svg');
      expect(svgText).toContain('Editor');

      const [png] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-png').click()]);
      expect(png.suggestedFilename()).toMatch(/\.png$/);
      const bytes = await (await import('node:fs/promises')).readFile((await png.path())!);
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    },
    { screenshot: false }
  );

  expect(errors, 'uncaught page errors').toEqual([]);
});
