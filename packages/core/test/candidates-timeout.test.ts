import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/storage.ts';
import { createCandidateQueue, ValidationError, IdempotencyError } from '../src/candidates.ts';

const seed = async (ttlMs?: number) => {
  const dir = await mkdtemp(join(tmpdir(), 'core-candt-'));
  const q = createCandidateQueue(await openStorage(dir), ttlMs !== undefined ? { ttlMs } : {});
  return { dir, q };
};
const input = { action: 'refund', params: { amount: '100.00' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '客户退货', level: 'external-effect' as const };

test('ttl boundary expires candidate with noone-available, not counted as reject', async () => {
  const { dir, q } = await seed(1000);
  try {
    const id = await q.propose(input);
    const [c] = await q.list();
    assert.equal(await q.expireOverdue(c.createdAt + 999), 0);
    assert.equal(await q.expireOverdue(c.createdAt + 1000), 1);
    const [c2] = await q.list();
    assert.equal(c2.status, 'expired');
    assert.equal(c2.nooneAvailable, true);
    assert.ok(!c2.decisions.some(d => d.kind === 'reject'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('default ttl is 24 hours and before boundary stays pending', async () => {
  const { dir, q } = await seed();
  try {
    await q.propose(input);
    const [c] = await q.list();
    assert.equal(c.ttlMs, 24 * 60 * 60 * 1000);
    assert.equal(await q.expireOverdue(c.createdAt + 24 * 60 * 60 * 1000 - 1), 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('external-effect succeed requires idempotency key', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    await q.approve(id, 'finance');
    await q.markExecuting(id);
    await assert.rejects(() => q.succeed(id, { refunded: true }), ValidationError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('duplicate idempotency key is rejected and isExecuted reports true', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    await q.approve(id, 'finance');
    await q.markExecuting(id);
    await q.succeed(id, { refunded: true }, 'refund-key-1');
    assert.equal(await q.isExecuted('refund-key-1'), true);
    const id2 = await q.propose({ ...input, sourceKey: 'order:SO-1:refund2' });
    await q.approve(id2, 'finance');
    await q.markExecuting(id2);
    await assert.rejects(() => q.succeed(id2, { refunded: true }, 'refund-key-1'), IdempotencyError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});