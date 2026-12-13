import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('importScenario matches objects by column signature when names differ', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nf-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'nf-d-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', 'customer.csv'), 'customer_id,customer_name\nC-1,ACME Inc.\n');
    const def: any = { objects: [{ name: '客户', properties: [{ name: 'customer_name', type: 'text', required: true }] }], links: [], actions: [] };
    const roles: any = [{ name: 'sales', objectGrants: { 客户: {} }, actionGrants: [] }];
    const svc = new OntologyService({ dataDir: dataDir, roles });
    await svc.saveOntology(def);
    const r = await svc.importScenario(dir, [{ file: 'customer.csv', objectType: 'customer', idColumn: 'customer_id' }]);
    assert.equal(r.outcome, 'loaded', JSON.stringify(r.errors));
    const rows = await svc.query('客户', {}, 'sales');
    assert.equal(rows.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});