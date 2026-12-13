import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { PermissionError } from '@ontology-agent/core';

const ROLES: any = [
  { name: 'sales', objectGrants: { order: {} }, actionGrants: [] },
  { name: 'manager', objectGrants: { order: {} }, actionGrants: [] },
  { name: 'finance', objectGrants: { order: {} }, actionGrants: [] },
];

test('approvalRoles from ontology gate approvals dynamically', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'apr-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'create-order', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: ['create-instance'], approvalRoles: ['manager'] }] };
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    await svc.saveOntology(def);
    const id = await svc.propose({ action: 'create-order', params: {}, evidence: [{ ref: 'x' }], reasoning: 't' });
    await assert.rejects(() => svc.approve(id, 'sales'), PermissionError);
    svc.switchRole('manager');
    await svc.approve(id, 'manager');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('visibleRoles restrict object reads by role', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vis-'));
  try {
    const def: any = { objects: [{ name: 'expense', visibleRoles: ['finance'], properties: [] }], links: [], actions: [] };
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    await svc.saveOntology(def);
    await svc.importCsv('id\nE-1\n', {}, 'expense', def);
    assert.deepEqual(await svc.query('expense', {}, 'sales'), []);
    assert.equal((await svc.query('expense', {}, 'finance')).length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});