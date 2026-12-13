import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkbenchModel, LEVEL_TEXT } from '../src/workbench-model.js';

test('workbench model maps display names, domains and levels', () => {
  const snap = { ontology: { objects: [{ name: 'payment', displayName: '收款单', visibleRoles: ['finance'], properties: [{ name: 'payment_type', displayName: '收款类型', type: 'text', required: true, allowedValues: ['定金', '尾款'] }] }], links: [{ name: 'l1', from: 'order', to: 'payment', cardinality: '1:N' }], actions: [{ name: 'record-payment', objectType: 'payment', level: 'external-effect', approvalRoles: ['finance'], affected: [], preconditions: [] }] }, pending_definitions: [], candidates: [], current_role: 'sales', mode: 'business' };
  const m = buildWorkbenchModel(snap);
  assert.equal(m.objects[0].displayName, '收款单');
  assert.equal(m.objects[0].properties[0].displayName, '收款类型');
  assert.deepEqual(m.objects[0].properties[0].allowedValues, ['定金', '尾款']);
  assert.equal(m.actions[0].levelText, '外部效果');
  assert.equal(LEVEL_TEXT['internal-write'], '内部写');
});