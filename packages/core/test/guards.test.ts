import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage, createQueryEngine, runGuards, validateOntology, auditOntologyClosure } from '@ontology-agent/core';

const seed = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'guard-'));
  const s = await openStorage(dir);
  const engine = createQueryEngine(s);
  await s.appendInstance('inquiry', 'IQ-1', { status: '已报价' });
  await s.appendInstance('inquiry', 'IQ-2', { status: '新' });
  await s.appendInstance('quotation', 'Q-1', { status: '待确认' });
  await s.appendInstance('quotation', 'Q-2', { status: '已确认' });
  return { dir, engine };
};

test('runGuards blocks state-transition from wrong state', async () => {
  const { dir, engine } = await seed();
  try {
    const def: any = { objectType: 'inquiry', functions: [{ fn: 'state-transition', idParam: 'inquiry_id', field: 'status', from: ['新'], to: '已确认' }] };
    const r1 = await runGuards(def, { inquiry_id: 'IQ-2' }, engine);
    assert.equal(r1.passed, true, JSON.stringify(r1.differences));
    const r2 = await runGuards(def, { inquiry_id: 'IQ-1' }, engine);
    assert.equal(r2.passed, false);
    assert.equal(r2.differences[0].actual, '已报价');
    const r3 = await runGuards(def, { inquiry_id: 'NOPE' }, engine);
    assert.equal(r3.passed, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('runGuards enforces preconditions on other objects', async () => {
  const { dir, engine } = await seed();
  try {
    const def: any = { preconditions: [{ objectType: 'quotation', idParam: 'quotation_id', field: 'status', in: ['已确认'] }] };
    const r1 = await runGuards(def, { quotation_id: 'Q-1' }, engine);
    assert.equal(r1.passed, false, JSON.stringify(r1.differences));
    const r2 = await runGuards(def, { quotation_id: 'Q-2' }, engine);
    assert.equal(r2.passed, true, JSON.stringify(r2.differences));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('validateOntology accepts state-transition entries and preconditions', () => {
  const def: any = { objects: [{ name: 'order', properties: [] }, { name: 'quotation', properties: [] }], links: [], actions: [{ name: 'ship', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'state-transition', idParam: 'order_id', field: 'status', from: ['已确认'], to: '已出运' }], preconditions: [{ objectType: 'quotation', idParam: 'quotation_id', field: 'status', in: ['已确认'] }] }] };
  assert.deepEqual(validateOntology(def).errors, []);
});

test('auditOntologyClosure reports states without entry or exit', () => {
  const def: any = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'a1', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'state-transition', idParam: 'x', field: 'status', from: ['新'], to: '已确认' }] }, { name: 'a2', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'state-transition', idParam: 'x', field: 'status', from: ['已确认'], to: '已结算' }] }] };
  const w = auditOntologyClosure(def);
  assert.ok(w.some((x: any) => x.objectType === 'order' && x.field === 'status' && x.noExit.includes('已结算')));
  assert.ok(w.some((x: any) => x.objectType === 'order' && x.field === 'status' && x.noEntry.includes('新')));
});