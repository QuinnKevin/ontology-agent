import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('amend-order update-instance without props applies candidate params', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'amend-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [{ name: 'status', type: 'text', required: true }, { name: 'delivery_date', type: 'date', required: false }, { name: 'reason', type: 'text', required: false }] }], links: [], actions: [{ name: 'amend-order', objectType: 'order', params: [{ name: 'order_id', type: 'text', required: true }, { name: 'delivery_date', type: 'date', required: false }, { name: 'reason', type: 'text', required: true }], checks: [], level: 'internal-write', functions: [{ fn: 'update-instance', idParam: 'order_id' }], affected: [] }] };
    const roles: any = [{ name: 'manager', objectGrants: { order: {} }, actionGrants: ['amend-order'] }];
    const svc = new OntologyService({ dataDir: dir, roles, initialRole: 'manager' });
    await svc.saveOntology(def);
    await svc.importCsv('id,status\nSO-1,已确认\n', { status: 'status' }, 'order', def);
    const id = await svc.propose({ action: 'amend-order', params: { order_id: 'SO-1', delivery_date: '2026-12-27', reason: '顺延一周' }, evidence: [{ ref: 'order:SO-1' }], reasoning: 't' });
    await svc.approve(id, 'manager');
    const r = await svc.executeCandidate(id);

    assert.equal(r.status, 'succeeded', JSON.stringify(r));
    const rows = await svc.query('order', {}, 'manager');
    assert.equal(rows[0].props.delivery_date, '2026-12-27');
  } finally { await rm(dir, { recursive: true, force: true }); }
});