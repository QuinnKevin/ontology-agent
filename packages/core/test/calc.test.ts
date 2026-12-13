import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moneyMultiply, moneyAdd, applyCalcAndDefaults } from '../src/calc.ts';
import { validateOntology } from '../src/model.ts';

test('moneyMultiply keeps two decimals without float drift', () => {
  assert.equal(moneyMultiply('112.00', 500), '56000.00');
  assert.equal(moneyMultiply('8.63', '8000'), '69040.00');
});

test('moneyAdd keeps two decimals', () => {
  assert.equal(moneyAdd('1.10', '2.20'), '3.30');
});

test('applyCalcAndDefaults fills defaults then calculates and overrides params', () => {
  const def: any = { functions: [{ fn: 'fill-default', param: 'currency', value: 'USD' }, { fn: 'calculate', field: 'line_amount_usd', op: 'multiply', a: { param: 'quantity' }, b: { param: 'unit_price_usd' } }] };
  const r = applyCalcAndDefaults(def, { quantity: 500, unit_price_usd: '112.00', line_amount_usd: '1.00' });
  assert.equal(r.currency, 'USD');
  assert.equal(r.line_amount_usd, '56000.00');
});

test('validateOntology accepts calculate and fill-default entry shapes', () => {
  const def: any = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'a1', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'calculate', field: 'total_amount_usd', op: 'multiply', a: { param: 'quantity' }, b: { param: 'unit_price_usd' } }, { fn: 'fill-default', param: 'currency', value: 'USD' }] }] };
  assert.deepEqual(validateOntology(def).errors, []);
});