import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('definition management requires admin mode', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mode-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: [] });
    await assert.rejects(() => svc.proposeDefinitions([{ id: 'o-1', kind: 'object', content: { name: 'x', properties: [] }, evidence: 't' }]), /业务模式/);
    svc.switchMode('admin');
    const ids = await svc.proposeDefinitions([{ id: 'o-1', kind: 'object', content: { name: 'x', properties: [] }, evidence: 't' }]);
    assert.equal(ids.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('duplicate candidate with same action and params is rejected', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dup-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'a1', objectType: 'order', params: [{ name: 'order_id', type: 'text', required: true }], checks: [], level: 'internal-write', functions: ['create-instance'] }] };
    const roles: any = [{ name: 'sales', objectGrants: { order: {} }, actionGrants: ['a1'] }];
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    await svc.propose({ action: 'a1', params: { order_id: 'SO-1' }, evidence: [{ ref: 'x' }], reasoning: 't' });
    await assert.rejects(() => svc.propose({ action: 'a1', params: { order_id: 'SO-1' }, evidence: [{ ref: 'x' }], reasoning: 't' }), /已有/);
    await svc.propose({ action: 'a1', params: { order_id: 'SO-2' }, evidence: [{ ref: 'x' }], reasoning: 't' });
  } finally { await rm(dir, { recursive: true, force: true }); }
});