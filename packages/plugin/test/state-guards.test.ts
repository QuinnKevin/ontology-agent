import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { ValidationError } from '@ontology-agent/core';
import { businessError } from '../src/business-format.js';

test('propose blocks transition from wrong state and executes the to-side', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'st-'));
  try {
    const def: any = { objects: [{ name: 'inquiry', properties: [{ name: 'status', type: 'text', required: true }] }], links: [], actions: [{ name: 'confirm-inquiry', objectType: 'inquiry', params: [{ name: 'inquiry_id', type: 'text', required: true }], checks: [], level: 'internal-write', functions: [{ fn: 'state-transition', idParam: 'inquiry_id', field: 'status', from: ['新'], to: '已确认' }] }] };
    const roles: any = [{ name: 'sales', objectGrants: { inquiry: {} }, actionGrants: ['confirm-inquiry'] }];
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    await svc.importCsv('id,status\nIQ-1,已报价\nIQ-2,新\n', { status: 'status' }, 'inquiry', def);
    await assert.rejects(() => svc.propose({ action: 'confirm-inquiry', params: { inquiry_id: 'IQ-1' }, evidence: [{ ref: 'inquiry:IQ-1' }], reasoning: 't' }), ValidationError);
    const id = await svc.propose({ action: 'confirm-inquiry', params: { inquiry_id: 'IQ-2' }, evidence: [{ ref: 'inquiry:IQ-2' }], reasoning: 't' });
    await svc.approve(id, 'sales');
    const r = await svc.executeCandidate(id);
    assert.equal(r.status, 'succeeded');
    const rows = await svc.query('inquiry', {}, 'sales');
    assert.equal(rows.find((x: any) => x.id === 'IQ-2')!.props.status, '已确认');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('businessError maps state-in differences to Chinese', () => {
  const e = new ValidationError('validation failed: [{"rule":"state-in","expected":"允许状态:新","actual":"已报价"}]');
  const text = businessError(e);
  assert.ok(text.includes('状态不符'));
  assert.ok(text.includes('已报价'));
  assert.ok(!text.includes('state-in'));
});