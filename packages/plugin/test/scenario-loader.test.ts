import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '@agent-platform/core';
import { OntologyService } from '../src/service.js';
import { validateDefinitionEntries, buildDefinitionFromEntries, loadScenarioFiles, preflightScenario } from '../src/scenario-loader.js';

const MINI_ENTRIES = [
  { id: 'o-customer', kind: 'object', content: { name: 'customer', properties: [{ name: 'name', type: 'text', required: true }, { name: 'owner', type: 'text', required: true }] }, evidence: [{ ref: 'customers.csv' }] },
  { id: 'o-contact', kind: 'object', content: { name: 'contact', properties: [{ name: 'name', type: 'text', required: true }, { name: 'customer_id', type: 'reference', required: true, refType: 'customer' }] }, evidence: [{ ref: 'contacts.csv' }] },
  { id: 'o-product', kind: 'object', content: { name: 'product', properties: [{ name: 'sku', type: 'text', required: true }, { name: 'unit_price', type: 'money', required: true }] }, evidence: [{ ref: 'products.csv' }] },
  { id: 'o-supplier', kind: 'object', content: { name: 'supplier', properties: [{ name: 'name', type: 'text', required: true }] }, evidence: [{ ref: 'suppliers.csv' }] },
  { id: 'o-inquiry', kind: 'object', content: { name: 'inquiry', properties: [{ name: 'customer_id', type: 'reference', required: true, refType: 'customer' }, { name: 'product_id', type: 'reference', required: true, refType: 'product' }, { name: 'quantity', type: 'number', required: true }, { name: 'status', type: 'text', required: true }] }, evidence: [{ ref: 'inquiries.csv' }] },
  { id: 'o-order', kind: 'object', content: { name: 'order', properties: [{ name: 'amount', type: 'money', required: true }, { name: 'status', type: 'text', required: true }] }, evidence: [{ ref: 'demo-script.md' }] },
  { id: 'l-cust-inq', kind: 'link', content: { name: 'customer-has-inquiry', from: 'customer', to: 'inquiry', cardinality: '1:N' }, evidence: [{ ref: 'inquiries.csv' }] },
  { id: 'a-settle', kind: 'action', content: { name: 'settle-order', objectType: 'order', params: [{ name: 'id', type: 'text', required: true }], checks: [], level: 'external-effect', functions: [{ fn: 'update-instance', idParam: 'id', props: { status: '已结算' } }] }, evidence: [{ ref: 'demo-script.md' }] },
];

const writeScenario = async (dir: string) => {
  await mkdir(join(dir, 'data'), { recursive: true });
  await writeFile(join(dir, 'data', 'customers.csv'), 'id,name,owner\nC-1,ACME,sales\n');
  await writeFile(join(dir, 'data', 'contacts.csv'), 'id,name,customer_id\nCT-1,Alice,C-1\n');
  await writeFile(join(dir, 'data', 'products.csv'), 'id,sku,unit_price\nP-1,SKU-1,8.00\n');
  await writeFile(join(dir, 'data', 'suppliers.csv'), 'id,name\nS-1,SupplierA\n');
  await writeFile(join(dir, 'data', 'inquiries.csv'), 'id,customer_id,product_id,quantity,status\nX-1,C-1,P-1,100,新\n');
  await writeFile(join(dir, 'ontology-candidates.json'), JSON.stringify(MINI_ENTRIES));
};

test('validateDefinitionEntries accepts catalog functions and rejects outside names', () => {
  const ok = [{ id: 'a-cat', kind: 'action', content: { name: 'x', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: ['state-transition', 'calculate', 'condition-branch', 'fill-default'] }, evidence: [{ ref: 'x' }] }];
  assert.deepEqual(validateDefinitionEntries(ok as any), []);
  const bad = [{ id: 'a-out', kind: 'action', content: { name: 'x2', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: ['delete-instance'] }, evidence: [{ ref: 'x' }] }];
  assert.ok(validateDefinitionEntries(bad as any).some((e: string) => e.includes('a-out')));
});

test('validateDefinitionEntries accepts the mini scenario and rejects bad entries', () => {
  assert.deepEqual(validateDefinitionEntries(MINI_ENTRIES as any), []);
  const badLevel = [...MINI_ENTRIES, { id: 'bad-1', kind: 'action', content: { name: 'x', objectType: 'order', params: [], checks: [], level: 'dangerous', functions: [] }, evidence: [{ ref: 'x' }] }];
  assert.ok(validateDefinitionEntries(badLevel as any).some((e: string) => e.includes('bad-1')));
  const badFn = [...MINI_ENTRIES, { id: 'bad-2', kind: 'action', content: { name: 'x2', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: ['delete-instance'] }, evidence: [{ ref: 'x' }] }];
  assert.ok(validateDefinitionEntries(badFn as any).some((e: string) => e.includes('bad-2')));
  const noEvidence = [...MINI_ENTRIES.slice(1), { id: 'bad-3', kind: 'object', content: { name: 'ghost', properties: [] } }];
  assert.ok(validateDefinitionEntries(noEvidence as any).some((e: string) => e.includes('bad-3')));
  });

test('buildDefinitionFromEntries maps objects, links and actions', () => {
  const def = buildDefinitionFromEntries(MINI_ENTRIES as any);
  assert.deepEqual(def.objects.map((o: any) => o.name), ['customer', 'contact', 'product', 'supplier', 'inquiry', 'order']);
  assert.deepEqual(def.links.map((l: any) => l.name), ['customer-has-inquiry']);
  assert.deepEqual(def.actions.map((a: any) => a.name), ['settle-order']);
});

test('preflightScenario reports missing files and bad entries without touching storage', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scenario-pre-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', 'customers.csv'), 'id,name,owner\nC-1,ACME,sales\n');
    const bad = [...MINI_ENTRIES, { id: 'bad-1', kind: 'action', content: { name: 'x', objectType: 'order', params: [], checks: [], level: 'dangerous', functions: [] }, evidence: [{ ref: 'x' }] }];
    const r1 = await preflightScenario(dir, bad as any);
    assert.ok(r1.errors.some((e: any) => e.reason.includes('bad-1')));
    const r2 = await preflightScenario(dir, MINI_ENTRIES as any);
    assert.ok(r2.errors.some((e: any) => e.file === 'contacts.csv'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('loadScenarioFiles imports base CSVs with zero errors', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scenario-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'scenario-data-'));
  try {
    await writeScenario(dir);
    const s = await openStorage(dataDir);
    const r = await loadScenarioFiles(dir, s, MINI_ENTRIES as any);
    assert.equal(r.errors.length, 0);
    assert.equal(r.imports.length, 5);
    const rows = []; for await (const x of s.scan('customer')) rows.push(x);
    assert.equal(rows.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});

test('service.loadScenario preset path imports demo-data and proposes v2 list', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scenario-svc-'));
  const realDir = join(process.cwd(), 'scenario-b2b');
  try {
    const roles: any = [{ name: 'sales', objectGrants: { customer: {}, order: {} }, actionGrants: ['settle-order'] }];
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology({ objects: [{ name: 'old', properties: [] }], links: [], actions: [] } as any);
    await svc.importCsv('id,name\nOLD-1,stale\n', { name: 'name' }, 'old');
    const r = await svc.loadScenario(realDir);
    assert.equal(r.errors.length, 0);
    assert.equal(r.imports.length, 17);
    assert.equal(r.ids.length, 0, '预置包出厂恢复,不再走候选批准');
    const onto = await svc.loadOntology();
    assert.equal(onto?.objects.length, 24, '预置本体直接生效');
    const rows = await svc.query('customer', {}, 'sales');
    assert.ok(rows.length > 0);
    assert.deepEqual(await svc.query('old', {}, 'sales'), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('service.loadScenario failure leaves existing data untouched', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scenario-fail-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'scenario-fail-data-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'ontology-candidates.json'), JSON.stringify([{ id: 'bad-1', kind: 'action', content: { name: 'x', objectType: 'order', params: [], checks: [], level: 'dangerous', functions: [] }, evidence: [{ ref: 'x' }] }]));
    const roles: any = [{ name: 'sales', objectGrants: { customer: {}, order: {} }, actionGrants: ['settle-order'] }];
    const svc = new OntologyService({ dataDir: dataDir, roles });
    await svc.saveOntology({ objects: [{ name: 'order', properties: [] }], links: [], actions: [] } as any);
    await svc.importCsv('id,name\nOLD-1,stale\n', { name: 'name' }, 'order');
    const r = await svc.loadScenario(dir);
    assert.equal(r.outcome, 'failed');
    assert.equal(r.cleared, false);
    assert.ok(r.errors.length > 0);
    const rows = await svc.query('order', {}, 'sales');
    assert.equal(rows.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});

test('settle-order action advances order status via update-instance', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-update-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [{ name: 'amount', type: 'money', required: true }, { name: 'status', type: 'text', required: false }] }], links: [], actions: [{ name: 'settle-order', objectType: 'order', params: [{ name: 'id', type: 'text', required: true }], checks: [], level: 'external-effect', functions: [{ fn: 'update-instance', idParam: 'id', props: { status: '已结算' } }] }] };
    const roles: any = [{ name: 'sales', objectGrants: { order: {} }, actionGrants: ['settle-order'] }];
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    await svc.importCsv('id,amount,status\nSO-1,1200.00,已出运\n', { amount: 'amount', status: 'status' }, 'order', def);
    const id = await svc.propose({ action: 'settle-order', params: { id: 'SO-1' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '结算' });
    await svc.approve(id, 'sales');
    const r = await svc.executeCandidate(id);
    assert.equal(r.status, 'succeeded');
    const rows = await svc.query('order', {}, 'sales');
    assert.equal(rows[0].props.status, '已结算');
    assert.equal(rows[0].props.amount, '1200.00');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('resetAll wipes instances, ontology, candidates and definitions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-reset-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [{ name: 'amount', type: 'money', required: true }] }], links: [], actions: [{ name: 'create-order', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: ['create-instance'] }] };
    const roles: any = [{ name: 'sales', objectGrants: { order: {} }, actionGrants: ['create-order'] }];
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    await svc.importCsv('id,amount\nSO-1,1200.00\n', { amount: 'amount' }, 'order', def);
    await svc.propose({ action: 'create-order', params: { amount: '9.00' }, evidence: [{ ref: 'x' }], reasoning: 't' });
    svc.switchMode('admin');
    await svc.proposeDefinitions([{ id: 'o-x', kind: 'object', content: { name: 'x', properties: [] }, evidence: [{ ref: 'x' }] }] as any);
    await svc.resetAll();
    assert.deepEqual(await svc.query('order', {}, 'sales'), []);
    const onto = await svc.loadOntology();
    assert.deepEqual(onto?.objects, []);
    assert.deepEqual(await svc.listCandidates(), []);
    assert.deepEqual(await svc.listDefinitionProposals(), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
