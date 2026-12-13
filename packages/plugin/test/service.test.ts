import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import type { OntologyDef, RoleDef } from '@ontology-agent/core';

const B2B: OntologyDef = {
  objects: [
    { name: 'kefu', properties: [{ name: 'name', type: 'text', required: true }, { name: 'owner', type: 'text', required: true }, { name: 'caigou-cost', type: 'money', required: false }] },
    { name: 'order', properties: [{ name: 'amount', type: 'money', required: true }] },
    { name: 'baojia', properties: [{ name: 'amount', type: 'money', required: true }] },
  ],
  links: [],
  actions: [{ name: 'create-quotation', objectType: 'baojia', params: [], checks: [{ kind: 'equals', left: { source: 'param', paramName: 'amount' }, right: { source: 'instance', type: 'order', id: 'SO-1', prop: 'amount' } }], level: 'internal-write', functions: [] }],
};
const ROLES: RoleDef[] = [
  { name: 'sales', objectGrants: { kefu: { rowFilter: { owner: 'A' } } }, actionGrants: ['create-quotation'] },
  { name: 'finance', objectGrants: { kefu: { visibleProps: ['name'] } }, actionGrants: [] },
];

const seed = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-'));
  const svc = new OntologyService({ dataDir: dir, roles: ROLES });
  await svc.saveOntology(B2B);
  await svc.importCsv('id,name,owner,caigou-cost\nC-1,ACME,A,100.00\nC-2,Beta,B,50.00\n', { name: 'name', owner: 'owner', 'caigou-cost': 'caigou-cost' }, 'kefu');
  await svc.importCsv('id,amount\nSO-1,1000.00\n', { amount: 'amount' }, 'order');
  return { dir, svc };
};

test('row-level filter applies per role', async () => {
  const { dir, svc } = await seed();
  try {
    const rows = await svc.query('kefu', {}, 'sales');
    assert.deepEqual(rows.map(r => r.id), ['C-1']);
    assert.deepEqual(await svc.query('kefu', {}, 'ghost'), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('column-level filter hides props per role', async () => {
  const { dir, svc } = await seed();
  try {
    const rows = await svc.query('kefu', {}, 'finance');
    assert.equal(rows.length, 2);
    assert.deepEqual(Object.keys(rows[0].props), ['name']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('propose runs ontology checks and blocks mismatch', async () => {
  const { dir, svc } = await seed();
  try {
    await assert.rejects(() => svc.propose({ action: 'create-quotation', params: { amount: '900.00' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '报价' }));
    const id = await svc.propose({ action: 'create-quotation', params: { amount: '1000.00' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '报价' });
    assert.ok(id);
    await svc.approve(id, 'sales');
    const [c] = await svc.listCandidates();
    assert.equal(c.status, 'approved');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('approve by role without grant is rejected', async () => {
  const { dir, svc } = await seed();
  try {
    const id = await svc.propose({ action: 'create-quotation', params: { amount: '1000.00' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '报价' });
    await assert.rejects(() => svc.approve(id, 'finance'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('executeCandidate applies create-instance and writes three audit layers', async () => {
  const { dir, svc } = await seed();
  try {
    const act: OntologyDef = { objects: [{ name: 'baojia', properties: [{ name: 'amount', type: 'money', required: true }] }], links: [], actions: [{ name: 'create-quotation', objectType: 'baojia', params: [], checks: [], level: 'internal-write', functions: ['create-instance'] }] };
    await svc.saveOntology(act);
    const id = await svc.propose({ action: 'create-quotation', params: { amount: '100.00' }, evidence: [{ ref: 'x' }], reasoning: 't' });
    await svc.approve(id, 'sales');
    const r = await svc.executeCandidate(id);
    assert.equal(r.status, 'succeeded');
    const rows = await svc.auditQuery({});
    assert.deepEqual(rows.map((x: any) => x.layer), ['proposal', 'decision', 'execution']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
