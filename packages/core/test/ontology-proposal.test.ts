import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewProposal, type ProposalEntry } from '../src/ontology-proposal.ts';
import type { OntologyDef } from '../src/model.ts';

const objEntry = (id: string, name: string, evidence?: string): ProposalEntry => ({ id, kind: 'object', content: { name, properties: [] }, evidence });

test('accept without evidence is refused and not applied', () => {
  const entries = [objEntry('o1', 'kefu')];
  const { applied, errors } = reviewProposal(entries, [{ id: 'o1', decision: 'accept' }]);
  assert.ok(errors.some(e => e.includes('evidence-required')));
  assert.deepEqual(applied.objects, []);
});

test('reject without reason is refused', () => {
  const entries = [objEntry('o1', 'kefu', 'invoices.csv')];
  const { errors } = reviewProposal(entries, [{ id: 'o1', decision: 'reject' }]);
  assert.ok(errors.some(e => e.includes('reject-reason-required')));
});

test('modify applies modifiedContent and keeps evidence', () => {
  const entries = [objEntry('o1', 'kefu', 'invoices.csv')];
  const { applied, errors } = reviewProposal(entries, [{ id: 'o1', decision: 'accept', modifiedContent: { name: 'kefu', properties: [{ name: 'country', type: 'text', required: false }] } }]);
  assert.deepEqual(errors, []);
  assert.deepEqual(applied.objects[0].properties, [{ name: 'country', type: 'text', required: false }]);
});

test('applied contains only accepted and modified entries', () => {
  const entries = [
    objEntry('o1', 'kefu', 'ev1'),
    objEntry('o2', 'order', 'ev2'),
    objEntry('o3', 'pending-one'),
    objEntry('o4', 'baojia', 'ev4'),
  ];
  const { applied } = reviewProposal(entries, [
    { id: 'o1', decision: 'accept' },
    { id: 'o2', decision: 'reject', reason: '重复定义' },
    { id: 'o4', decision: 'accept' },
  ]);
  assert.deepEqual(applied.objects.map(o => o.name).sort(), ['baojia', 'kefu']);
});

test('second review merges onto current def keeping confirmed entries', () => {
  const entries1 = [objEntry('o1', 'kefu', 'ev1'), objEntry('o3', 'pending-one')];
  const first = reviewProposal(entries1, [{ id: 'o1', decision: 'accept' }]);
  const entries2 = [objEntry('o3b', 'order', 'ev2')];
  const second = reviewProposal(entries2, [{ id: 'o3b', decision: 'accept' }], first.applied);
  assert.deepEqual(second.applied.objects.map(o => o.name).sort(), ['kefu', 'order']);
});

test('property entries merge into object without wiping existing properties', () => {
  const current: OntologyDef = { objects: [{ name: 'kefu', properties: [{ name: 'country', type: 'text', required: false }] }], links: [], actions: [] };
  const entries: ProposalEntry[] = [
    { id: 'p1', kind: 'property', content: { object: 'kefu', property: { name: 'name', type: 'text', required: true } }, evidence: 'ev' },
    { id: 'p2', kind: 'property', content: { object: 'kefu', property: { name: 'limit', type: 'money', required: false } }, evidence: 'ev' },
  ];
  const { applied, errors } = reviewProposal(entries, [{ id: 'p1', decision: 'accept' }, { id: 'p2', decision: 'accept' }], current);
  assert.deepEqual(errors, []);
  assert.deepEqual(applied.objects[0].properties.map(p => p.name), ['country', 'name', 'limit']);
});

test('validation errors keep applied unchanged (atomic no-apply)', () => {
  const entries = [
    objEntry('o1', 'dup', 'ev'),
    objEntry('o2', 'dup', 'ev'),
  ];
  const { applied, errors } = reviewProposal(entries, [{ id: 'o1', decision: 'accept' }, { id: 'o2', decision: 'accept' }]);
  assert.ok(errors.some(e => e.includes('duplicate-object')));
  assert.deepEqual(applied.objects, []);
});

test('reviewed entries expose status and keep evidence; changes record before/after', () => {
  const entries = [objEntry('o1', 'kefu', 'invoices.csv')];
  const { reviewed, changes } = reviewProposal(entries, [{ id: 'o1', decision: 'accept', modifiedContent: { name: 'kefu', properties: [{ name: 'country', type: 'text', required: false }] } }]);
  assert.equal(reviewed[0].status, 'modified');
  assert.equal(reviewed[0].evidence, 'invoices.csv');
  assert.equal(entries[0].evidence, 'invoices.csv');
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].before, { name: 'kefu', properties: [] });
  assert.deepEqual(changes[0].after, { name: 'kefu', properties: [{ name: 'country', type: 'text', required: false }] });
});