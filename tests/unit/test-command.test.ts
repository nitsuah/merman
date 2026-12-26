import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Runs one throwaway test file with the reporter flags `npm test` uses.
function runWithNpmTestReporters(source: string) {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  const flags = scripts.test.split('tsx --test ')[1].split(' ').filter((a: string) => a.startsWith('--'));
  const dir = mkdtempSync(join(tmpdir(), 'merman-'));
  try {
    const file = join(dir, 'broken.test.mjs');
    writeFileSync(file, source);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT; // otherwise the child reports to this run instead of on its own
    return spawnSync(process.execPath, ['--test', ...flags, file], { env, encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('npm test fails when a describe block throws before registering tests', () => {
  const run = runWithNpmTestReporters("import { describe } from 'node:test';\ndescribe('broken', () => { missing(); });\n");
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stderr, /FAILED: broken .*missing is not defined/);
});

test('npm test still passes a failing todo test, even with an empty reason', () => {
  const run = runWithNpmTestReporters("import { it } from 'node:test';\nit('later', { todo: '' }, () => { missing(); });\n");
  assert.equal(run.status, 0, run.stdout + run.stderr);
});
