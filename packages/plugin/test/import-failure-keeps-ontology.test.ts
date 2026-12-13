import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('mid-import failure clears data but keeps the approved ontology', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fi-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'fi-d-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', 'customer.csv'), 'customer_id,customer_name,credit_limit_usd\nC-1,ACME Inc.,not-a-number\n');
    const def: any = { objects: [{ name: 'customer', properties: [{ name: 'customer_name', type: 'text', required: true }, { name: 'credit_limit_usd', type: 'money', required: true }] }], links: [], actions: [] };
    const roles: any = [{ name: 'sales', objectGrants: { customer: {} }, actionGrants: [] }];
    const svc = new OntologyService({ dataDir: dataDir, roles });
    await svc.saveOntology(def);
    const r = await svc.importScenario(dir, [{ file: 'customer.csv', objectType: 'customer', idColumn: 'customer_id' }]);
    assert.equal(r.outcome, 'failed', JSON.stringify(r.errors));
    assert.ok(r.errors.some((e: any) => e.reason.includes('money')), JSON.stringify(r.errors));
    const onto = await svc.loadOntology();
    assert.equal(onto?.objects.length, 1, '导入失败不应清掉已批准的本体');
    assert.deepEqual(await svc.query('customer', {}, 'sales'), [], '失败后实例应被清空');
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});

test('no-match failure reports expected columns and keeps ontology', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fi2-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'fi2-d-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', 'customer.csv'), 'customer_id,customer_name\nC-1,ACME Inc.\n');
    const def: any = { objects: [{ name: 'customer', properties: [{ name: 'name', type: 'text', required: true }] }], links: [], actions: [] };
    const svc = new OntologyService({ dataDir: dataDir, roles: [] });
    await svc.saveOntology(def);
    const r = await svc.importScenario(dir, [{ file: 'customer.csv', objectType: 'customer', idColumn: 'customer_id' }]);
    assert.equal(r.outcome, 'failed');
    assert.ok(r.errors[0].reason.includes('customer_name'), JSON.stringify(r.errors));
    const onto = await svc.loadOntology();
    assert.equal(onto?.objects.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});