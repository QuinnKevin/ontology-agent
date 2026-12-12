import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/storage.ts';
import { createQueryEngine } from '../src/query.ts';

const seed = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'core-query-'));
  const s = await openStorage(dir);
  await s.appendInstance('kefu', 'C-1', { name: 'ACME', country: 'US', status: 'open' });
  await s.appendInstance('kefu', 'C-2', { name: 'Beta', country: 'DE', status: 'open' });
  await s.appendInstance('kefu', 'C-3', { name: 'Gamma', country: 'CN', status: 'closed' });
  return { dir, engine: createQueryEngine(s) };
};

test('find by equality', async () => {
  const { dir, engine } = await seed();
  try {
    const rows = await engine.find('kefu', { status: 'open' });
    assert.deepEqual(rows.map(r => r.id).sort(), ['C-1', 'C-2']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('find by in list', async () => {
  const { dir, engine } = await seed();
  try {
    const rows = await engine.find('kefu', { country: { in: ['US', 'DE'] } });
    assert.deepEqual(rows.map(r => r.id).sort(), ['C-1', 'C-2']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('get missing returns null', async () => {
  const { dir, engine } = await seed();
  try {
    assert.equal(await engine.get('kefu', 'NOPE'), null);
    assert.equal((await engine.get('kefu', 'C-1'))!.id, 'C-1');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('find unmatched returns empty array', async () => {
  const { dir, engine } = await seed();
  try {
    assert.deepEqual(await engine.find('kefu', { status: 'archived' }), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('instances appended after first query are visible', async () => {
  const { dir, engine } = await seed();
  try {
    assert.equal((await engine.find('kefu', { status: 'open' })).length, 2);
    const s = await openStorage(dir);
    await s.appendInstance('kefu', 'C-9', { name: 'Delta', country: 'US', status: 'open' });
    assert.equal((await engine.find('kefu', { status: 'open' })).length, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});