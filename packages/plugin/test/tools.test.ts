import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { TOOL_NAMES, handleQuery, handleSubmitCandidate, handleListCandidates, handleProposeDefinition, applyApproval, checkEvidence } from '../src/tool-handlers.js';
import type { OntologyDef, RoleDef } from '@ontology-agent/core';

const B2B: OntologyDef = { objects: [{ name: 'kefu', properties: [{ name: 'name', type: 'text', required: true }, { name: 'owner', type: 'text', required: true }] }], links: [], actions: [{ name: 'create-quotation', objectType: 'kefu', params: [], checks: [], level: 'internal-write', functions: [] }] };
const ROLES: RoleDef[] = [{ name: 'sales', objectGrants: { kefu: { rowFilter: { owner: 'A' } } }, actionGrants: ['create-quotation'] }];
const seed = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tools-'));
  const svc = new OntologyService({ dataDir: dir, roles: ROLES });
  await svc.saveOntology(B2B);
  await svc.importCsv('id,name,owner\nC-1,ACME,A\nC-2,Beta,B\n', { name: 'name', owner: 'owner' }, 'kefu');
  return { dir, svc };
};

test('tool surface has no decision powers', () => {
  assert.deepEqual(TOOL_NAMES, ['ontology_query', 'ontology_submit_candidate', 'ontology_list_candidates', 'ontology_propose_definition', 'ontology_load_scenario', 'ontology_switch_role']);
  assert.ok(!TOOL_NAMES.some(n => /approve|reject|revoke|execute/.test(n)));
});

test('handleQuery respects row filter', async () => {
  const { dir, svc } = await seed();
  try {
    const r = await handleQuery({ object_type: 'kefu' }, svc, 'sales');
    assert.equal(r.count, 1);
    assert.equal(r.rows![0].id, 'C-1');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('handleSubmitCandidate proposes without executing', async () => {
  const { dir, svc } = await seed();
  try {
    const r = await handleSubmitCandidate({ action: 'create-quotation', params: { name: 'Q1' }, evidence: [{ ref: 'kefu:C-1' }], reasoning: '报价' }, svc);
    assert.equal(r.status, 'pending');
    assert.ok(r.candidate_id);
    const [c] = await svc.listCandidates();
    assert.equal(c.status, 'pending');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('handleProposeDefinition rejects entries without evidence', async () => {
  const { dir, svc } = await seed();
  svc.switchMode('admin');
  try {
    await assert.rejects(() => handleProposeDefinition({ entries: [{ id: 'o1', kind: 'object', content: { name: 'order', properties: [] } }] }, svc));
    const ok = await handleProposeDefinition({ entries: [{ id: 'o1', kind: 'object', content: { name: 'order', properties: [] }, evidence: 'orders.csv' }] }, svc);
    assert.deepEqual(ok.proposed_ids, ['o1']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('applyApproval maps allowed-once to approved', async () => {
  const { dir, svc } = await seed();
  try {
    const id = await svc.propose({ action: 'create-quotation', params: {}, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't' });
    const r = await applyApproval(svc, id, 'sales', 'allowed-once');
    assert.equal(r.status, 'approved');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('applyApproval maps rejected with reason to rejected', async () => {
  const { dir, svc } = await seed();
  try {
    const id = await svc.propose({ action: 'create-quotation', params: {}, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't' });
    const r = await applyApproval(svc, id, 'sales', 'rejected', '金额不对');
    assert.equal(r.status, 'rejected');
    const [c] = await svc.listCandidates();
    assert.ok(c.decisions.some(d => d.kind === 'reject' && d.reason === '金额不对'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('applyApproval leaves pending on unavailable', async () => {
  const { dir, svc } = await seed();
  try {
    const id = await svc.propose({ action: 'create-quotation', params: {}, evidence: [{ ref: 'kefu:C-1' }], reasoning: 't' });
    const r = await applyApproval(svc, id, 'sales', 'unavailable');
    assert.equal(r.status, 'pending');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('checkEvidence rejects empty evidence', () => {
  const r = checkEvidence([]);
  assert.equal(r?.status, 'rejected');
  assert.ok(r?.note.includes('缺少数据依据'));
  assert.equal(checkEvidence([{ ref: 'order:SO-1' }]), null);
});
