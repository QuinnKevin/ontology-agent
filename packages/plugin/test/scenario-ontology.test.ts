import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStorage, reviewProposal, validateOntology } from '@agent-platform/core';
import { validateDefinitionEntries, importSource, DEMO_SPEC, buildDefinitionFromEntries } from '../src/scenario-loader.js';

const scenarioDir = fileURLToPath(new URL('../scenario-b2b/', import.meta.url));
const loadEntries = async () => JSON.parse(await readFile(join(scenarioDir, 'ontology-candidates.json'), 'utf8'));

test('scenario candidate list v2 is valid and fully effective', async () => {
  const entries = await loadEntries();
  assert.equal(entries.length, 58);
  assert.deepEqual(validateDefinitionEntries(entries), []);
  const decisions = entries.map((e: any) => ({ id: e.id, decision: 'accept' as const }));
  const r = reviewProposal(entries, decisions);
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.equal(r.applied.objects.length, 24);
  assert.equal(r.applied.links.length, 8);
  assert.equal(r.applied.actions.length, 26);
  assert.deepEqual(validateOntology(r.applied).errors, []);
  const invoice = r.applied.actions.find((a: any) => a.name === 'create-invoice');
  assert.ok(invoice, 'create-invoice 缺失');
  assert.ok(invoice.checks.some((c: any) => c.kind === 'equals' && c.right?.type === 'order' && c.right?.idParam === 'order_id'));
  assert.ok(invoice.functions.some((f: any) => typeof f === 'object' && f.fn === 'update-instance' && f.objectType === 'order'));
  assert.ok(invoice.affected?.some((x: any) => x.objectType === 'order' && x.idParam === 'order_id'));
  const settle = r.applied.actions.find((a: any) => a.name === 'settle-order');
  assert.ok(settle, 'settle-order 缺失');
  assert.ok(settle!.functions.some((f: any) => typeof f === 'object' && f.fn === 'update-instance' && f.props?.status === '已结算'));
  for (const a of r.applied.actions) {
    assert.ok(!a.params.some((p: any) => p.name === 'id' || p.name === 'status'), a.name + ' 参数含内部标识');
  }
});

test('demo-data 17 tables import against the candidate definition with zero errors', async () => {
  const entries = await loadEntries();
  const def = buildDefinitionFromEntries(entries);
  const dir = await mkdtemp(join(tmpdir(), 'scenario-full-'));
  try {
    const s = await openStorage(dir);
    const r = await importSource(join(scenarioDir, 'demo-data'), s, def, DEMO_SPEC);
    assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
    assert.equal(r.imports.length, 17);
    for (const imp of r.imports) {
      assert.ok((imp.result as any).imported > 0, imp.objectType + ' 无导入行');
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});