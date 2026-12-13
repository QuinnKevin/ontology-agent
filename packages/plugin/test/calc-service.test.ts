import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('execute stores engine-computed amount and default, ignoring agent params', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'calc-svc-'));
  try {
    const def: any = { objects: [{ name: 'quotation', properties: [] }], links: [], actions: [{ name: 'create-quotation', objectType: 'quotation', params: [{ name: 'quantity', type: 'text', required: true }, { name: 'unit_price_usd', type: 'money', required: true }], checks: [], level: 'internal-write', functions: [{ fn: 'fill-default', param: 'currency', value: 'USD' }, { fn: 'calculate', field: 'total_amount_usd', op: 'multiply', a: { param: 'quantity' }, b: { param: 'unit_price_usd' } }, 'create-instance'] }] };
    const roles: any = [{ name: 'sales', objectGrants: { quotation: {} }, actionGrants: ['create-quotation'] }];
    const svc = new OntologyService({ dataDir: dir, roles });
    await svc.saveOntology(def);
    const id = await svc.propose({ action: 'create-quotation', params: { quantity: '500', unit_price_usd: '112.00', total_amount_usd: '1.00' }, evidence: [{ ref: 'x' }], reasoning: 't' });
    await svc.approve(id, 'sales');
    const r = await svc.executeCandidate(id);
    assert.equal(r.status, 'succeeded');
    const rows = await svc.query('quotation', {}, 'sales');
    assert.equal(rows[0].props.total_amount_usd, '56000.00');
    assert.equal(rows[0].props.currency, 'USD');
  } finally { await rm(dir, { recursive: true, force: true }); }
});