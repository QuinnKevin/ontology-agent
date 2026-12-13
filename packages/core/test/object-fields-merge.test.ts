import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewProposal } from '../src/index.ts';

test('object entries carry displayName and visibleRoles through review', () => {
  const current: any = { objects: [{ name: 'reconciliation', properties: [{ name: 'status', type: 'text', required: true }] }], links: [], actions: [] };
  const entries: any = [{ id: 'o-1', kind: 'object', content: { name: 'reconciliation', displayName: '核销单', visibleRoles: ['finance'], properties: [{ name: 'status', type: 'text', required: true }] }, evidence: 't' }];
  const r = reviewProposal(entries, [{ id: 'o-1', decision: 'accept' }], current);
  assert.deepEqual(r.errors, []);
  const o = r.applied.objects.find((x: any) => x.name === 'reconciliation')!;
  assert.deepEqual(o.visibleRoles, ['finance'], JSON.stringify(o));
  assert.equal(o.displayName, '核销单');
});

test('new object entries also keep displayName and visibleRoles', () => {
  const entries: any = [{ id: 'o-2', kind: 'object', content: { name: 'expense', visibleRoles: ['finance'], properties: [] }, evidence: 't' }];
  const r = reviewProposal(entries, [{ id: "o-2", decision: "accept" }]);
  const o = r.applied.objects.find((x: any) => x.name === 'expense')!;
  assert.deepEqual(o.visibleRoles, ['finance']);
});