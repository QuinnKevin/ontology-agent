import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('index.js parses without syntax errors', () => {
  const r = spawnSync(process.execPath, ['--check', 'index.js'], { cwd: process.cwd(), encoding: 'utf8' });
  assert.equal(r.status, 0, String(r.stderr).slice(0, 400));
});