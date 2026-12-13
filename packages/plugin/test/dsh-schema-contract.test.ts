import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('tool parameter schemas never use required: false (DSH rejects it)', () => {
  const src = readFileSync(fileURLToPath(new URL('../index.js', import.meta.url)), 'utf8');
  assert.ok(!/required:\s*false/.test(src), 'DSH 工具参数不支持 required: false,可选参数必须省略 required');
});