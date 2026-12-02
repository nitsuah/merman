#!/usr/bin/env node
// Headless render: Mermaid file -> SVG/PNG in merman's own look.
//   npm run render -- in.mmd out.svg
//   npm run render -- in.mmd out.png --scale 2 --dark
//   cat in.mmd | npm run render -- - out.svg
// Loads the single-file build (dist-single/index.html, built on demand) in
// headless Chrome with #mmd=<base64url> and calls window.merman.export*().
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { ROUTES, routeHash } from './render-args.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--scale', '--html', '--chrome', '--timeout', '--route'].includes(args[i - 1])));
const [input, output] = positional;

if (!input || !output || !/\.(svg|png)$/i.test(output)) {
  console.error('usage: npm run render -- <in.mmd|-> <out.svg|out.png> [--dark] [--scale 2] [--chrome PATH] [--html dist-single/index.html] [--route smart|orthogonal|curved]');
  process.exit(2);
}

const route = routeHash(args);
if (route === null) {
  console.error(`[merman] --route must be one of: ${ROUTES.join(', ')}`);
  process.exit(2);
}

const source = input === '-' ? readFileSync(0, 'utf8') : readFileSync(input, 'utf8');

let html = resolve(root, opt('html', 'dist-single/index.html'));
if (!existsSync(html)) {
  console.error('[merman] building single-file app (dist-single/) ...');
  execSync('npm run build:single', { cwd: root, stdio: 'inherit' });
}

function findChrome() {
  const fromEnv = opt('chrome') ?? process.env.MERMAN_CHROME ?? process.env.CHROME_PATH;
  if (fromEnv) return fromEnv;
  const candidates = [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find(p => existsSync(p));
}

const { chromium } = await import('playwright-core');
const executablePath = findChrome();
let browser;
try {
  browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
} catch (e) {
  console.error('[merman] could not start Chrome. Install Chrome, set MERMAN_CHROME, or run `npx playwright install chromium`.');
  console.error(String(e.message ?? e).split('\n')[0]);
  process.exit(1);
}

try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  // offline: only the local file may load
  await context.route('**/*', r => (/^(file|data|blob):/.test(r.request().url()) ? r.continue() : r.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  if (flag('dark')) await page.addInitScript(() => { try { localStorage.setItem('infra-theme', 'dark'); } catch {} });
  const b64 = Buffer.from(source, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await page.goto(`${pathToFileURL(html).href}#mmd=${b64}${route}`);
  await page.waitForFunction(() => window.merman?.ready(), null, { timeout: Number(opt('timeout', 20000)) });

  const unknown = await page.evaluate(() => window.merman.unknown());
  for (const u of unknown) console.error(`[merman] warning: line ${u.line} not understood (kept as-is): ${u.text}`);

  const isDark = flag('dark');
  if (extname(output).toLowerCase() === '.svg') {
    const svg = await page.evaluate((o) => window.merman.exportSvg(o), { isDark });
    writeFileSync(output, svg);
  } else {
    const scale = Number(opt('scale', 2));
    const dataUrl = await page.evaluate(([s, o]) => window.merman.exportPng(s, o), [scale, { isDark }]);
    writeFileSync(output, Buffer.from(dataUrl.split(',')[1], 'base64'));
  }
  if (errors.length) console.error('[merman] page errors:', errors.join(' | '));
  console.error(`[merman] wrote ${output}`);
} finally {
  await browser.close();
}
