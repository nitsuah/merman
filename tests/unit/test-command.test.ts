import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('npm test fails when a describe block throws before registering tests', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  const flags = scripts.test.split('tsx --test ')[1].split(' ').filter((a: string) => a.startsWith('--'));
  const dir = mkdtempSync(join(tmpdir(), 'merman-'));
  try {
    const file = join(dir, 'broken.test.mjs');
    writeFileSync(file, "import { describe } from 'node:test';\ndescribe('broken', () => { missing(); });\n");
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT; // otherwise the child reports to this run instead of on its own
    const run = spawnSync(process.execPath, ['--test', ...flags, file], { env, encoding: 'utf8' });
    assert.equal(run.status, 1, run.stdout + run.stderr);
    assert.match(run.stderr, /FAILED: broken .*missing is not defined/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
