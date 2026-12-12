import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/storage.ts';
import { createAuditLog } from '../src/audit.ts';

const seed = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'core-audit-'));
  const log = await createAuditLog(await openStorage(dir));
  return { dir, log };
};

test('three layers append and query in order by objectType', async () => {
  const { dir, log } = await seed();
  try {
    await log.appendProposal({ objectType: 'baojia', objectId: 'B-1', actor: 'agent', at: '2026-12-13T01:00:00Z', detail: { reasoning: '依据询盘 X-1' } });
    await log.appendDecision({ objectType: 'baojia', objectId: 'B-1', actor: 'alice', at: '2026-12-13T01:01:00Z', detail: { decision: 'approve' } });
    await log.appendExecution({ objectType: 'baojia', objectId: 'B-1', actor: '', at: '2026-12-13T01:02:00Z', detail: { changes: { created: 'B-1' } } });
    const rows = await log.query({ objectType: 'baojia' });
    assert.deepEqual(rows.map(r => r.layer), ['proposal', 'decision', 'execution']);
    assert.equal(rows.length, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('filter by actor and by time range', async () => {
  const { dir, log } = await seed();
  try {
    await log.appendDecision({ objectType: 'baojia', actor: 'alice', at: '2026-12-13T01:00:00Z', detail: {} });
    await log.appendDecision({ objectType: 'baojia', actor: 'bob', at: '2026-12-13T02:00:00Z', detail: {} });
    assert.deepEqual((await log.query({ actor: 'alice' })).map(r => r.actor), ['alice']);
    assert.equal((await log.query({ from: '2026-12-13T01:30:00Z' })).length, 1);
    assert.equal((await log.query({ to: '2026-12-13T01:30:00Z' })).length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gap flag survives roundtrip for explicit marking', async () => {
  const { dir, log } = await seed();
  try {
    await log.appendProposal({ objectType: 'baojia', actor: 'agent', at: '2026-12-13T01:00:00Z', detail: {}, gap: true });
    const [r] = await log.query({ objectType: 'baojia' });
    assert.equal(r.gap, true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});