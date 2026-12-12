import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOntology, type OntologyDef } from '../src/model.ts';

const dupNameDef: OntologyDef = { objects: [{ name: 'kefu', properties: [] }, { name: 'kefu', properties: [] }], links: [], actions: [] };
const linkMissingDef: OntologyDef = { objects: [{ name: 'kefu', properties: [] }], links: [{ name: 'has', from: 'kefu', to: 'quotation', cardinality: '1:N' }], actions: [] };
const badLevelDef: OntologyDef = { objects: [{ name: 'kefu', properties: [] }], links: [], actions: [{ name: 'do', objectType: 'kefu', params: [], checks: [], level: 'dangerous' as never, functions: [] }] };
const B2B_SUBSET: OntologyDef = {
  objects: [
    { name: 'kefu', properties: [{ name: 'name', type: 'text', required: true }, { name: 'country', type: 'text', required: true }] },
    { name: 'xunpan', properties: [{ name: 'customer', type: 'reference', required: true, refType: 'kefu' }] },
    { name: 'baojia', properties: [{ name: 'amount', type: 'money', required: true }] },
  ],
  links: [{ name: 'has', from: 'kefu', to: 'xunpan', cardinality: '1:N' }],
  actions: [{ name: 'create-quotation', objectType: 'baojia', params: [], checks: [], level: 'internal-write', functions: [] }],
};

test('rejects duplicate object names', () => {
  const errors = validateOntology(dupNameDef).errors;
  assert.ok(errors.some(e => e.includes('duplicate-object')));
});
test('rejects link to missing object', () => {
  const errors = validateOntology(linkMissingDef).errors;
  assert.ok(errors.some(e => e.includes('link-endpoint-missing')));
});
test('rejects unknown consequence level', () => {
  const errors = validateOntology(badLevelDef).errors;
  assert.ok(errors.some(e => e.includes('unknown-level')));
});
test('accepts valid b2b subset', () => {
  const errors = validateOntology(B2B_SUBSET).errors;
  assert.deepEqual(errors, []);
});
test('rejects unknown property type', () => {
  const def: OntologyDef = { objects: [{ name: 'kefu', properties: [{ name: 'amount', type: 'amount' as never, required: true }] }], links: [], actions: [] };
  const errors = validateOntology(def).errors;
  assert.ok(errors.some(e => e.includes('invalid-property-type')));
});
