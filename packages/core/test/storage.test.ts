import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage, DuplicateIdError } from '../src/storage.ts';

const tmp = async () => mkdtemp(join(tmpdir(), 'core-storage-'));
const collect = async (s: any, type: string) => { const rows = []; for await (const r of s.scan(type)) rows.push(r); return rows; };

test('append and scan roundtrip', async () => {
  const dir = await tmp();
  try {
    const s = await openStorage(dir);
    await s.appendInstance('kefu', 'C-1', { name: 'ACME', country: 'US' });
    assert.deepEqual(await collect(s, 'kefu'), [{ id: 'C-1', props: { name: 'ACME', country: 'US' } }]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('duplicate id throws DuplicateIdError', async () => {
  const dir = await tmp();
  try {
    const s = await openStorage(dir);
    await s.appendInstance('kefu', 'C-1', { name: 'ACME' });
    await assert.rejects(() => s.appendInstance('kefu', 'C-1', { name: 'OTHER' }), DuplicateIdError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('reset clears instances', async () => {
  const dir = await tmp();
  try {
    const s = await openStorage(dir);
    await s.appendInstance('kefu', 'C-1', { name: 'ACME' });
    await s.reset();
    assert.deepEqual(await collect(s, 'kefu'), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('reopen persists ontology and instances', async () => {
  const dir = await tmp();
  try {
    const def = { objects: [{ name: 'kefu', properties: [] }], links: [], actions: [] };
    const s = await openStorage(dir);
    await s.saveOntology(def);
    await s.appendInstance('kefu', 'C-1', { name: 'ACME' });
    const s2 = await openStorage(dir);
    assert.deepEqual(await s2.loadOntology(), def);
    assert.deepEqual(await collect(s2, 'kefu'), [{ id: 'C-1', props: { name: 'ACME' } }]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});