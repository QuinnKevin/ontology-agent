import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOntology } from '../src/model.ts';

test('properties accept sourceColumn, displayName and allowedValues', () => {
  const def: any = { objects: [{ name: '客户', properties: [{ name: 'name_cn', type: 'text', required: true, sourceColumn: 'customer_name', displayName: '客户名称', allowedValues: ['A', 'B'] }] }], links: [], actions: [] };
  assert.deepEqual(validateOntology(def).errors, []);
});

test('rejects non-string allowedValues entries', () => {
  const def: any = { objects: [{ name: '客户', properties: [{ name: 'name_cn', type: 'text', required: true, allowedValues: [1] }] }], links: [], actions: [] };
  assert.ok(validateOntology(def).errors.some((e: string) => e.includes('allowed-values')));
});