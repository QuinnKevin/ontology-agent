import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

const roles: any = [{ name: 'sales', objectGrants: { order: {}, 'packing-list': {}, invoice: {} }, actionGrants: ['create-order', 'create-invoice'] }];

test('create-instance auto-numbers and merges default props', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-num-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [{ name: 'amount', type: 'money', required: true }, { name: 'status', type: 'text', required: true }] }], links: [], actions: [{ name: 'create-order', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'create-instance', props: { status: '已确认' } }] }] };
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    for (const amount of ['800.00', '900.00']) {
      const id = await svc.propose({ action: 'create-order', params: { amount }, evidence: [{ ref: 'x' }], reasoning: 't' });
      await svc.approve(id, 'sales');
      await svc.executeCandidate(id);
    }
    const rows = await svc.query('order', {}, 'sales');
    assert.deepEqual(rows.map(r => r.id).sort(), ['SO-1', 'SO-2']);
    for (const r of rows) assert.equal(r.props.status, '已确认');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('execution audit carries affected objects and query aggregates by them', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-aff-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [{ name: 'status', type: 'text', required: true }] }, { name: 'invoice', properties: [{ name: 'amount', type: 'money', required: true }] }], links: [], actions: [{ name: 'create-invoice', objectType: 'invoice', params: [{ name: 'order_id', type: 'text', required: true }, { name: 'amount', type: 'money', required: true }], checks: [], level: 'internal-write', functions: ['create-instance', { fn: 'update-instance', objectType: 'order', idParam: 'order_id', props: { status: '已开票' } }], affected: [{ objectType: 'order', idParam: 'order_id' }] }] };
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    await svc.importCsv('id,status\nSO-1,已出运\n', { status: 'status' }, 'order', def);
    const id = await svc.propose({ action: 'create-invoice', params: { order_id: 'SO-1', amount: '800.00' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '开票' });
    await svc.approve(id, 'sales');
    await svc.executeCandidate(id);
    const rows = await svc.auditQuery({ objectType: 'order', objectId: 'SO-1' });
    assert.ok(rows.some((r: any) => r.objectType === 'invoice'));
    assert.ok(rows.some((r: any) => r.layer === 'proposal'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});