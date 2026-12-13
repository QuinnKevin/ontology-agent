import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewProposal } from '../src/ontology-proposal.ts';

test('action field references are validated against existing object properties', () => {
  const entries: any = [
    { id: 'o1', kind: 'object', content: { name: 'order', properties: [{ name: 'total_amount', type: 'money', required: true }] }, evidence: 'demo' },
    { id: 'o2', kind: 'object', content: { name: 'invoice', properties: [] }, evidence: 'demo' },
    { id: 'a1', kind: 'action', content: { name: 'issue-invoice', objectType: 'invoice', level: 'external-effect', params: [{ name: 'order_id', type: 'reference', refType: 'order' }, { name: 'amount', type: 'money' }], checks: [{ kind: 'equals', left: { source: 'param', paramName: 'amount' }, right: { source: 'instance', idParam: 'order_id', type: 'order', prop: 'total_amount_usd' } }], functions: [{ fn: 'create-instance' }] }, evidence: 'demo' },
  ];
  const r = reviewProposal(entries, [{ id: 'o1', decision: 'accept' }, { id: 'o2', decision: 'accept' }, { id: 'a1', decision: 'accept' }], { objects: [], links: [], actions: [] });
  assert.equal(r.errors.length, 1, JSON.stringify(r.errors));
  assert.ok(String(r.errors[0]).includes('total_amount_usd'), String(r.errors[0]));
  assert.ok(String(r.errors[0]).includes('total_amount'), '应提示可用字段:' + String(r.errors[0]));
});