import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOntology, type OntologyDef } from '../src/model.ts';

test('accepts affected declarations on actions', () => {
  const def: OntologyDef = { objects: [{ name: 'order', properties: [] }, { name: 'packing-list', properties: [] }], links: [], actions: [{ name: 'a1', objectType: 'packing-list', params: [], checks: [], level: 'internal-write', functions: ['create-instance'], affected: [{ objectType: 'order', idParam: 'order_id' }] }] };
  assert.deepEqual(validateOntology(def).errors, []);
});

test('rejects affected targeting missing object or bad idParam', () => {
  const def1: OntologyDef = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'a1', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [], affected: [{ objectType: 'ghost', idParam: 'x' }] }] };
  assert.ok(validateOntology(def1).errors.some(e => e.includes('invalid-affected')));
  const def2: OntologyDef = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'a2', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [], affected: [{ objectType: 'order', idParam: 7 as never }] }] };
  assert.ok(validateOntology(def2).errors.some(e => e.includes('invalid-affected')));
});

test('accepts create function entries with default props and rejects non-object props', () => {
  const ok: OntologyDef = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'a1', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'create-instance', props: { status: '已确认' } }] }] };
  assert.deepEqual(validateOntology(ok).errors, []);
  const bad: OntologyDef = { objects: [{ name: 'order', properties: [] }], links: [], actions: [{ name: 'a2', objectType: 'order', params: [], checks: [], level: 'internal-write', functions: [{ fn: 'create-instance', props: 'x' as never }] }] };
  assert.ok(validateOntology(bad).errors.some(e => e.includes('invalid-function')));
});