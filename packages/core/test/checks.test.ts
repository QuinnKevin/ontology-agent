import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStorage } from '../src/storage.ts';
import { createQueryEngine } from '../src/query.ts';
import { runChecks } from '../src/checks.ts';
import type { CheckDef } from '../src/model.ts';

const seed = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'core-checks-'));
  const s = await openStorage(dir);
  await s.appendInstance('order', 'SO-1', { amount: '1000.00' });
  return { dir, engine: createQueryEngine(s) };
};
const amountEquals: CheckDef = { kind: 'equals', left: { source: 'param', paramName: 'amount' }, right: { source: 'instance', type: 'order', id: 'SO-1', prop: 'amount' } };

test('amount equals passes when values match', async () => {
  const { dir, engine } = await seed();
  try {
    const r = await runChecks([amountEquals], { amount: '1000.00' }, engine);
    assert.equal(r.passed, true);
    assert.deepEqual(r.differences, []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('amount equals fails with difference listed', async () => {
  const { dir, engine } = await seed();
  try {
    const r = await runChecks([amountEquals], { amount: '900.00' }, engine);
    assert.equal(r.passed, false);
    assert.deepEqual(r.differences, [{ rule: 'equals', expected: '1000.00', actual: '900.00' }]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('in-range rejects below min', async () => {
  const { dir, engine } = await seed();
  try {
    const r = await runChecks([{ kind: 'in-range', field: { source: 'param', paramName: 'qty' }, min: 1 }], { qty: 0 }, engine);
    assert.equal(r.passed, false);
    assert.deepEqual(r.differences, [{ rule: 'in-range', expected: '>= 1', actual: 0 }]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('equals with missing param does not pass silently', async () => {
  const { dir, engine } = await seed();
  try {
    const r = await runChecks([amountEquals], {}, engine);
    assert.equal(r.passed, false);
    assert.equal(r.differences[0].rule, 'equals');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('equals with bad instance id does not pass silently', async () => {
  const { dir, engine } = await seed();
  try {
    const bad: CheckDef = { kind: 'equals', left: { source: 'param', paramName: 'amount' }, right: { source: 'instance', type: 'order', id: 'SO-9', prop: 'amount' } };
    const r = await runChecks([bad], { amount: '1000.00' }, engine);
    assert.equal(r.passed, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('in-range with missing param does not pass silently', async () => {
  const { dir, engine } = await seed();
  try {
    const r = await runChecks([{ kind: 'in-range', field: { source: 'param', paramName: 'qty' }, min: 1 }], {}, engine);
    assert.equal(r.passed, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});