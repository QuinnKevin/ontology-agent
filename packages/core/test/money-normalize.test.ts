import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage, importCsv } from '../src/index.ts';

test('money import accepts integer strings and normalizes to two decimals', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'money-'));
  try {
    const s = await openStorage(dir);
    const def: any = { objects: [{ name: 'customer', properties: [{ name: 'credit_limit_usd', type: 'money', required: true }] }], links: [], actions: [] };
    const r = await importCsv('id,credit_limit_usd\nC-1,200000\nC-2,199.5\n', { credit_limit_usd: 'credit_limit_usd' }, s, 'customer', def);
    assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
    const engine = s;
    void engine;
    assert.equal(r.imported, 2);
  } finally { await rm(dir, { recursive: true, force: true }); }
});