import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { buildSnapshot } from '../src/tool-handlers.js';

test('snapshot includes role-filtered instance data per object', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'snap-'));
  try {
    const def: any = { objects: [{ name: 'customer', properties: [{ name: 'customer_name', type: 'text', required: true }] }, { name: 'expense', visibleRoles: ['finance'], properties: [] }], links: [], actions: [] };
    const roles: any = [{ name: 'sales', objectGrants: { customer: {} }, actionGrants: [] }, { name: 'finance', objectGrants: { customer: {}, expense: {} }, actionGrants: [] }];
    const svc = new OntologyService({ dataDir: dir, roles, initialRole: 'sales' });
    await svc.saveOntology(def);
    await svc.importCsv('id,customer_name\nC-1,ACME\nC-2,Beta\n', { customer_name: 'customer_name' }, 'customer', def);
    const snap = await buildSnapshot(svc);
    const cust = snap.data.find((d: any) => d.objectType === 'customer')!;
    assert.equal(cust.count, 2);
    assert.equal(cust.rows[0].props.customer_name, 'ACME');
    const exp = snap.data.find((d: any) => d.objectType === 'expense')!;
    assert.equal(exp.count, 0, '业务员不可见费用对象');
  } finally { await rm(dir, { recursive: true, force: true }); }
});