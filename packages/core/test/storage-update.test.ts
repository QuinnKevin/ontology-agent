import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage, InstanceNotFoundError } from '../src/storage.ts';

const tmp = async () => mkdtemp(join(tmpdir(), 'core-storage-update-'));
const collect = async (s: any, type: string) => { const rows = []; for await (const r of s.scan(type)) rows.push(r); return rows; };

test('updateInstance merges new props into existing instance', async () => {
  const dir = await tmp();
  try {
    const s = await openStorage(dir);
    await s.appendInstance('order', 'SO-1', { amount: '1200.00', status: '已确认' });
    await s.updateInstance('order', 'SO-1', { status: '已出运' });
    assert.deepEqual(await collect(s, 'order'), [{ id: 'SO-1', props: { amount: '1200.00', status: '已出运' } }]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('updateInstance persists across reopen', async () => {
  const dir = await tmp();
  try {
    const s = await openStorage(dir);
    await s.appendInstance('order', 'SO-1', { amount: '1200.00' });
    await s.updateInstance('order', 'SO-1', { status: '已出运' });
    const s2 = await openStorage(dir);
    assert.deepEqual(await collect(s2, 'order'), [{ id: 'SO-1', props: { amount: '1200.00', status: '已出运' } }]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('updateInstance throws InstanceNotFoundError for missing instance', async () => {
  const dir = await tmp();
  try {
    const s = await openStorage(dir);
    await assert.rejects(() => s.updateInstance('order', 'NOPE', { status: '已出运' }), InstanceNotFoundError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});