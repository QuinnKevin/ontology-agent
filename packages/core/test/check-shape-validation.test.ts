import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOntology, reviewProposal } from '../src/index.ts';

test('validateOntology rejects checks without kind', () => {
  const def = { objects: [{ name: 'inquiry', properties: [] }], links: [], actions: [{ name: 'a1', objectType: 'inquiry', params: [], checks: [{ equals: '新询盘', property: 'status' }], level: 'internal-write', functions: ['update-instance'] }] };
  const errs = validateOntology(def as any).errors;
  assert.ok(errs.some((e: string) => e.includes('invalid-check')), JSON.stringify(errs));
});

test('reviewProposal applies nothing when a check is malformed', () => {
  const entries = [{ id: 'a-1', kind: 'action', content: { name: 'a1', objectType: 'inquiry', params: [], checks: [{ equals: 'x', property: 'y' }], level: 'internal-write', functions: ['update-instance'] }, evidence: 't' }];
  const r = reviewProposal(entries as any, [{ id: 'a-1', decision: 'accept' }] as any);
  assert.ok(r.errors.some((e: string) => e.includes('invalid-check')), JSON.stringify(r.errors));
  assert.equal(r.applied.actions.length, 0, '坏校验不得生效');
});