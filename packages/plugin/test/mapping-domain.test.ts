import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { ValidationError } from '@agent-platform/core';
import { businessError, formatQuery, buildLabelMap } from '../src/business-format.js';

test('import maps source columns onto business-named properties via sourceColumn', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mp-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'mp-d-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', 'customer.csv'), 'customer_id,customer_name\nC-1,ACME Inc.\n');
    const def: any = { objects: [{ name: '客户', properties: [{ name: 'name_cn', type: 'text', required: true, sourceColumn: 'customer_name', displayName: '客户名称' }] }], links: [], actions: [] };
    const roles: any = [{ name: 'sales', objectGrants: { 客户: {} }, actionGrants: [] }];
    const svc = new OntologyService({ dataDir: dataDir, roles });
    await svc.saveOntology(def);
    const r = await svc.importScenario(dir, [{ file: 'customer.csv', objectType: 'customer', idColumn: 'customer_id' }]);
    assert.equal(r.outcome, 'loaded', JSON.stringify(r.errors));
    const rows = await svc.query('客户', {}, 'sales');
    assert.equal(rows[0].props.name_cn, 'ACME Inc.');
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});

test('buildLabelMap and formatInstances use ontology display names', () => {
  const labels = buildLabelMap({ objects: [{ name: '客户', displayName: '客户档案', properties: [{ name: 'name_cn', displayName: '客户名称' }] }], links: [], actions: [] } as any);
  assert.equal(labels['客户'], '客户档案');
  assert.equal(labels['name_cn'], '客户名称');
  const text = formatQuery('客户', { rows: [{ id: 'C-1', props: { name_cn: 'ACME' } }] }, labels);
  assert.ok(text.includes('客户档案'), text);
  assert.ok(text.includes('客户名称'), text);
});

test('propose rejects values outside the property domain', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vd-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [{ name: 'status', type: 'text', required: true, allowedValues: ['已确认', '已出运'] }] }], links: [], actions: [{ name: 'create-order', objectType: 'order', params: [{ name: 'status', type: 'text', required: true }], checks: [], level: 'internal-write', functions: ['create-instance'] }] };
    const roles: any = [{ name: 'sales', objectGrants: { order: {} }, actionGrants: ['create-order'] }];
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    await assert.rejects(() => svc.propose({ action: 'create-order', params: { status: '草稿' }, evidence: [{ ref: 'x' }], reasoning: 't' }), ValidationError);
    const id = await svc.propose({ action: 'create-order', params: { status: '已确认' }, evidence: [{ ref: 'x' }], reasoning: 't' });
    assert.ok(typeof id === 'string');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('businessError maps value-domain differences to Chinese', () => {
  const e = new ValidationError('validation failed: [{"rule":"value-domain","expected":"允许值:已确认/已出运","actual":"草稿"}]');
  const text = businessError(e);
  assert.ok(text.includes('已确认'));
  assert.ok(!text.includes('value-domain'));
});