import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/storage.ts';
import { createAuditLog } from '../src/audit.ts';

test('audit query aggregates by affected object id', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'core-audit-agg-'));
  try {
    const s = await openStorage(dir);
    const audit = await createAuditLog(s);
    const at = '2026-12-13T10:00:00.000Z';
    await audit.appendExecution({ objectType: 'packing-list', actor: 'sales', at, detail: { changes: [{ fn: 'create-instance', objectType: 'packing-list', id: 'PL-1' }], affected: [{ objectType: 'order', id: 'SO-1' }] } });
    await audit.appendExecution({ objectType: 'order', actor: 'sales', at, detail: { changes: [{ fn: 'create-instance', objectType: 'order', id: 'SO-1' }] } });
    await audit.appendExecution({ objectType: 'payment', actor: 'finance', at, detail: { changes: [], affected: [{ objectType: 'order', id: 'SO-2' }] } });
    const rows = await audit.query({ objectType: 'order', objectId: 'SO-1' });
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map(r => r.objectType).sort(), ['order', 'packing-list']);
    const all = await audit.query({ objectType: 'order' });
    assert.equal(all.length, 3);
  } finally { await rm(dir, { recursive: true, force: true }); }
});