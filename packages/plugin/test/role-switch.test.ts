import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { businessError } from '../src/business-format.js';
import { PermissionError } from '@agent-platform/core';

const ROLES: any = [
  { name: 'sales', objectGrants: { order: {} }, actionGrants: ['confirm-inquiry'] },
  { name: 'manager', objectGrants: { order: {} }, actionGrants: ['create-order'] },
  { name: 'finance', objectGrants: { order: {} }, actionGrants: ['settle-order'] },
];

const settleDef: any = { objects: [{ name: 'order', properties: [{ name: 'status', type: 'text', required: true }] }], links: [], actions: [{ name: 'settle-order', objectType: 'order', params: [{ name: 'id', type: 'text', required: true }], checks: [], level: 'external-effect', functions: [{ fn: 'update-instance', idParam: 'id', props: { status: '已结算' } }] }] };

test('switchRole changes who may approve', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-role-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    await svc.saveOntology(settleDef);
    await svc.importCsv('id,status\nSO-1,已收款\n', { status: 'status' }, 'order', settleDef);
    assert.equal(svc.currentRole, 'sales');
    const id = await svc.propose({ action: 'settle-order', params: { id: 'SO-1' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '结算' });
    await assert.rejects(() => svc.approve(id, 'sales'), PermissionError);
    svc.switchRole('finance');
    assert.equal(svc.currentRole, 'finance');
    await svc.approve(id, 'finance');
    const rows = await svc.auditQuery({});
    const dec: any = rows.find((r: any) => r.layer === 'decision');
    assert.equal(dec.actor, 'finance');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('switchRole rejects unknown role', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-role2-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    assert.throws(() => svc.switchRole('ghost'), /角色不存在/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('permission denial hints at switching identity', () => {
  const text = businessError(new PermissionError('x cannot approve y'));
  assert.ok(text.includes('请切换身份'));
});