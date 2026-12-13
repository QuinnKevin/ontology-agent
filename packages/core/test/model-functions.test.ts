import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOntology, type OntologyDef } from '../src/model.ts';

const base: OntologyDef = {
  objects: [
    { name: 'order', properties: [{ name: 'status', type: 'text', required: true }] },
    { name: 'invoice', properties: [] },
  ],
  links: [],
  actions: [],
};

test('accepts string function entries', () => {
  const def: OntologyDef = { ...base, actions: [{ name: 'a1', objectType: 'invoice', params: [], checks: [], level: 'internal-write', functions: ['create-instance', 'update-instance'] }] };
  assert.deepEqual(validateOntology(def).errors, []);
});

test('accepts object function entry with cross-object target', () => {
  const def: OntologyDef = { ...base, actions: [{ name: 'a2', objectType: 'invoice', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'update-instance', objectType: 'order', idParam: 'order_id', props: { status: '已出运' } }] }] };
  assert.deepEqual(validateOntology(def).errors, []);
});

test('rejects unknown function name', () => {
  const def: OntologyDef = { ...base, actions: [{ name: 'a3', objectType: 'invoice', params: [], checks: [], level: 'internal-write', functions: ['delete-instance' as never] }] };
  assert.ok(validateOntology(def).errors.some(e => e.includes('invalid-function')));
});

test('rejects object function entry without fn', () => {
  const def: OntologyDef = { ...base, actions: [{ name: 'a4', objectType: 'invoice', params: [], checks: [], level: 'internal-write', functions: [{ objectType: 'order' } as never] }] };
  assert.ok(validateOntology(def).errors.some(e => e.includes('invalid-function')));
});

test('rejects object function entry targeting missing object', () => {
  const def: OntologyDef = { ...base, actions: [{ name: 'a5', objectType: 'invoice', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'update-instance', objectType: 'ghost' } as never] }] };
  assert.ok(validateOntology(def).errors.some(e => e.includes('invalid-function')));
});