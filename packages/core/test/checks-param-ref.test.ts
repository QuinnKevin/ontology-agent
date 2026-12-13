import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage, createQueryEngine, runChecks } from '@ontology-agent/core';

test('equals check resolves instance refs by param id', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'chk-param-'));
  try {
    const s = await openStorage(dir);
    await s.appendInstance('order', 'SO-7', { total_amount_usd: '800.00' });
    const engine = createQueryEngine(s);
    const r1 = await runChecks([{ kind: 'equals', left: { source: 'param', paramName: 'amount_usd' }, right: { source: 'instance', type: 'order', idParam: 'order_id', prop: 'total_amount_usd' } }], { amount_usd: '800.00', order_id: 'SO-7' }, engine);
    assert.equal(r1.passed, true, JSON.stringify(r1.differences));
    const r2 = await runChecks([{ kind: 'equals', left: { source: 'param', paramName: 'amount_usd' }, right: { source: 'instance', type: 'order', idParam: 'order_id', prop: 'total_amount_usd' } }], { amount_usd: '999.00', order_id: 'SO-7' }, engine);
    assert.equal(r2.passed, false);
    assert.equal(r2.differences[0].expected, '800.00');
    assert.equal(r2.differences[0].actual, '999.00');
  } finally { await rm(dir, { recursive: true, force: true }); }
});