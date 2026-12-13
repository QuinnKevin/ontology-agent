import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { PermissionError } from '@ontology-agent/core';

const ROLES: any = [
  { name: 'sales', objectGrants: {}, actionGrants: ['known-action'] },
  { name: 'manager', objectGrants: {}, actionGrants: ['create-order'] },
  { name: 'finance', objectGrants: {}, actionGrants: [] },
];

test('ungranted internal-write actions fall back to current identity', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fb1-'));
  try {
    const def: any = { objects: [{ name: 'quotation', properties: [] }], links: [], actions: [{ name: 'generate-quotation', objectType: 'quotation', params: [], checks: [], level: 'internal-write', functions: ['create-instance'] }] };
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    await svc.saveOntology(def);
    const id = await svc.propose({ action: 'generate-quotation', params: {}, evidence: [{ ref: 'x' }], reasoning: 't' });
    await svc.approve(id, 'sales');
    const [c] = await svc.listCandidates();
    assert.equal(c.status, 'approved');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('ungranted external-effect actions require finance', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fb2-'));
  try {
    const def: any = { objects: [{ name: 'invoice', properties: [] }], links: [], actions: [{ name: 'issue-invoice', objectType: 'invoice', params: [], checks: [], level: 'external-effect', functions: ['create-instance'] }] };
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    await svc.saveOntology(def);
    const id = await svc.propose({ action: 'issue-invoice', params: {}, evidence: [{ ref: 'x' }], reasoning: 't' });
    await assert.rejects(() => svc.approve(id, 'sales'), PermissionError);
    svc.switchRole('finance');
    await svc.approve(id, 'finance');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('explicit grants still win over fallback', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fb3-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'create-order', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: ['create-instance'] }] };
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    await svc.saveOntology(def);
    const id = await svc.propose({ action: 'create-order', params: {}, evidence: [{ ref: 'x' }], reasoning: 't' });
    await assert.rejects(() => svc.approve(id, 'sales'), PermissionError);
    svc.switchRole('manager');
    await svc.approve(id, 'manager');
  } finally { await rm(dir, { recursive: true, force: true }); }
});