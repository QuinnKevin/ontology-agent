import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOntology } from '../src/model.ts';

test('rejects unknown property fields such as enum', () => {
  const def: any = { objects: [{ name: 'payment', properties: [{ name: 'payment_type', type: 'text', required: true, enum: ['定金'] }] }], links: [], actions: [] };
  const errs = validateOntology(def).errors;
  assert.ok(errs.some((e: string) => e.includes('enum')), JSON.stringify(errs));
  assert.ok(errs.some((e: string) => e.includes('allowedValues')), JSON.stringify(errs));
});

test('rejects unknown action and object fields', () => {
  const def: any = { objects: [{ name: 'x', properties: [], foo: 1 }], links: [], actions: [{ name: 'a1', objectType: 'x', params: [], checks: [], level: 'internal-write', functions: ['create-instance'], note: 'x' }] };
  const errs = validateOntology(def).errors;
  assert.ok(errs.some((e: string) => e.includes('foo')));
  assert.ok(errs.some((e: string) => e.includes('note')));
});