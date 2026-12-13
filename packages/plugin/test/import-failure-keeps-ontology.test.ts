import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('failed import clears data but keeps the approved ontology', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fi-'));
  const dataDir = await mkdtemp(join(tmpdir(), 'fi-d-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    await writeFile(join(dir, 'data', 'customer.csv'), 'customer_id,customer_name\nC-1,ACME Inc.\n');
    const def: any = { objects: [{ name: 'customer', properties: [{ name: 'customer_name', type: 'text', required: true }] }], links: [], actions: [] };
    const svc = new OntologyService({ dataDir: dataDir, roles: [] });
    await svc.saveOntology(def);
    const r = await svc.importScenario(dir, [{ file: 'customer.csv', objectType: 'ghost', idColumn: 'customer_id' }]);
    assert.equal(r.outcome, 'failed');
    assert.ok(r.errors[0].reason.includes('customer_name'), JSON.stringify(r.errors));
    const onto = await svc.loadOntology();
    assert.equal(onto?.objects.length, 1, '导入失败不应清掉已批准的本体');
  } finally { await rm(dir, { recursive: true, force: true }); await rm(dataDir, { recursive: true, force: true }); }
});