import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('resetData clears instances and audit but keeps ontology', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'svc-rd-'));
  try {
    const def: any = { objects: [{ name: 'order', properties: [] }], links: [], actions: [] };
    const svc = new OntologyService({ dataDir: dir, roles: [] });
    await svc.saveOntology(def);
    await svc.importCsv('id,amount\nSO-1,800.00\n', { amount: 'amount' }, 'order', def);
    await svc.resetData();
    assert.deepEqual(await svc.query('order', {}, 'sales'), []);
    const onto = await svc.loadOntology();
    assert.equal(onto?.objects.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});