import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/storage.ts';
import { createCandidateQueue, StateError, PermissionError, ValidationError } from '../src/candidates.ts';

const seed = async (canApprove?: (a: string, action: string) => boolean) => {
  const dir = await mkdtemp(join(tmpdir(), 'core-cand-'));
  const q = createCandidateQueue(await openStorage(dir), { canApprove });
  return { dir, q };
};
const input = { action: 'create-quotation', params: { amount: '1000.00' }, evidence: [{ ref: 'xunpan:X-1' }], reasoning: '客户确认报价', level: 'internal-write' as const };

test('happy path pending to succeeded', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    await q.approve(id, 'alice');
    await q.markExecuting(id);
    await q.succeed(id, { created: 'baojia:B-1' });
    const [c] = await q.list();
    assert.equal(c.status, 'succeeded');
    assert.ok(c.decisions.some(d => d.kind === 'approve' && d.actor === 'alice'));
    assert.ok(c.execution);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('reject without reason throws ValidationError', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    await assert.rejects(() => q.reject(id, 'alice', ''), ValidationError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('revoke non-approved candidate throws StateError and status unchanged', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    await assert.rejects(() => q.revoke(id, 'alice', 'wrong'), StateError);
    assert.equal((await q.list())[0].status, 'pending');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('succeed from non-executing throws StateError', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    await assert.rejects(() => q.succeed(id, {}), StateError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('approve without permission throws PermissionError', async () => {
  const { dir, q } = await seed(() => false);
  try {
    const id = await q.propose(input);
    await assert.rejects(() => q.approve(id, 'mallory'), PermissionError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('same sourceKey while pending dedupes to existing id', async () => {
  const { dir, q } = await seed();
  try {
    const id1 = await q.propose({ ...input, sourceKey: 'xunpan:X-1:quote' });
    const id2 = await q.propose({ ...input, sourceKey: 'xunpan:X-1:quote' });
    assert.equal(id1, id2);
    const [c] = await q.list();
    assert.equal(c.duplicate, true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('fail then dispose closes the loop', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    await q.approve(id, 'alice');
    await q.markExecuting(id);
    await q.fail(id, 'timeout');
    await q.dispose(id, '对账完成');
    assert.equal((await q.list())[0].status, 'disposed');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('approve rejects candidate with no evidence', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose({ ...input, evidence: [] });
    await assert.rejects(() => q.approve(id, 'alice'), ValidationError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('propose runs injected validation and blocks on failure', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'core-candv-'));
  const q = createCandidateQueue(await openStorage(dir), {
    validate: async (action, params) => ({ passed: String(params.amount) === '1000.00', differences: [{ rule: 'equals', expected: '1000.00', actual: String(params.amount) }] }),
  });
  try {
    await assert.rejects(() => q.propose({ ...input, params: { amount: '900.00' } }), ValidationError);
    const ok = await q.propose({ ...input, params: { amount: '1000.00' } });
    assert.ok(ok);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('revoke without permission throws PermissionError', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'core-candv2-'));
  const q = createCandidateQueue(await openStorage(dir), { canApprove: () => true, canRevoke: () => false });
  try {
    const id = await q.propose(input);
    await q.approve(id, 'alice');
    await assert.rejects(() => q.revoke(id, 'alice', 'wrong'), PermissionError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('concurrent double approve: one wins, one gets StateError', async () => {
  const { dir, q } = await seed();
  try {
    const id = await q.propose(input);
    const results = await Promise.allSettled([q.approve(id, 'alice'), q.approve(id, 'bob')]);
    const ok = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected' && (r as PromiseRejectedResult).reason instanceof StateError).length;
    assert.equal(ok, 1);
    assert.equal(failed, 1);
    assert.equal((await q.list())[0].decisions.filter(d => d.kind === 'approve').length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});