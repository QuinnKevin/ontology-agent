import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';

test('proposeDefinitions rejects actions referencing missing fields at submission time', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'propose-xref-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: [] });
    await svc.switchMode('admin');
    const entries: any = [
      { id: 'o1', kind: 'object', content: { name: 'order', properties: [{ name: 'total_amount', type: 'money', required: true }] }, evidence: 'demo' },
      { id: 'a1', kind: 'action', content: { name: 'issue-invoice', objectType: 'order', level: 'external-effect', params: [{ name: 'amount', type: 'money' }], checks: [{ kind: 'equals', left: { source: 'param', paramName: 'amount' }, right: { source: 'instance', type: 'order', idParam: 'order_id', prop: 'total_amount_usd' } }], functions: [{ fn: 'update-instance' }] }, evidence: 'demo' },
    ];
    await assert.rejects(() => svc.proposeDefinitions(entries), /total_amount_usd/);
    assert.equal((await svc.listDefinitionProposals()).length, 0, '坏候选不进队列');
  } finally { await rm(dir, { recursive: true, force: true }); }
});