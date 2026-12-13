import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStorage, reviewProposal, validateOntology } from '@agent-platform/core';
import { validateDefinitionEntries, loadScenarioFiles } from '../src/scenario-loader.js';

const scenarioDir = fileURLToPath(new URL('../scenario-b2b/', import.meta.url));
const loadEntries = async () => JSON.parse(await readFile(join(scenarioDir, 'ontology-candidates.json'), 'utf8'));

test('scenario candidate list is valid and fully effective', async () => {
  const entries = await loadEntries();
  assert.equal(entries.length, 24);
  assert.deepEqual(validateDefinitionEntries(entries), []);
  const decisions = entries.map((e: any) => ({ id: e.id, decision: 'accept' as const }));
  const r = reviewProposal(entries, decisions);
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.equal(r.applied.objects.length, 12);
  assert.equal(r.applied.links.length, 2);
  assert.equal(r.applied.actions.length, 10);
  assert.deepEqual(validateOntology(r.applied).errors, []);
  const invoice = r.applied.actions.find((a: any) => a.name === 'create-invoice');
  assert.ok(invoice, 'create-invoice 缺失');
  assert.ok(invoice.checks.some((c: any) => c.kind === 'equals' && c.right?.type === 'order' && c.right?.id === 'SO-1'));
  assert.ok(invoice.functions.some((f: any) => typeof f === 'object' && f.fn === 'update-instance' && f.objectType === 'order'));
  const settle = r.applied.actions.find((a: any) => a.name === 'settle-order');
  assert.ok(settle, 'settle-order 缺失');
  assert.ok(settle!.functions.some((f: any) => typeof f === 'object' && f.fn === 'update-instance' && f.props?.status === '已结算'));
});

test('scenario files import against the candidate definition with zero errors', async () => {
  const entries = await loadEntries();
  const dir = await mkdtemp(join(tmpdir(), 'scenario-full-'));
  try {
    const s = await openStorage(dir);
    const r = await loadScenarioFiles(scenarioDir, s, entries);
    assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
    assert.equal(r.imports.length, 5);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
