import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatQuery, formatCandidates, formatSubmit, formatDefinitions, formatAudit, formatDefinitionSubmit, businessError } from '../src/business-format.js';
import { PermissionError, ValidationError, StateError } from '@ontology-agent/core';

test('formatQuery speaks business, not JSON', () => {
  const r = { count: 1, rows: [{ id: 'auto-1', props: { amount: '100.00' } }] };
  const text = formatQuery('baojia', r);
  assert.ok(text.includes('共 1 条记录'));
  assert.ok(text.includes('金额 100.00'));
  assert.ok(!text.includes('count'));
  assert.ok(!text.includes('rows'));
});

test('formatQuery empty result', () => {
  const text = formatQuery('kefu', { count: 0, rows: [] });
  assert.ok(text.includes('没有记录'));
});

test('formatCandidates lists business status', () => {
  const text = formatCandidates({ count: 1, candidates: [{ id: 'c1', action: 'create-quotation', status: 'pending', level: 'internal-write', createdAt: 1, hasEvidence: true }] });
  assert.ok(text.includes('待批准'));
  assert.ok(text.includes('create-quotation'));
  assert.ok(!text.includes('candidates'));
});

test('formatSubmit covers approved and rejected', () => {
  const ok = formatSubmit({ candidate_id: 'c1', outcome: 'allowed-once', status: 'approved', execution: 'succeeded' });
  assert.ok(ok.includes('已批准'));
  assert.ok(ok.includes('执行成功'));
  const rej = formatSubmit({ candidate_id: 'c1', outcome: 'rejected', status: 'rejected' });
  assert.ok(rej.includes('已驳回'));
});

test('formatDefinitions reads business-like', () => {
  const text = formatDefinitions({ ontology: { objects: [{ name: 'kefu', properties: [{ name: 'name', type: 'text', required: true }] }], links: [], actions: [{ name: 'create-quotation', objectType: 'baojia', params: [], checks: [], level: 'internal-write', functions: [] }] }, pending_definitions: [] });
  assert.ok(text.includes('kefu'));
  assert.ok(text.includes('待批'));
  assert.ok(!text.includes('objectType'));
});

test('formatAudit renders three layers in order', () => {
  const text = formatAudit([{ layer: 'proposal', objectType: 'baojia', actor: 'agent', at: '2026-12-13T01:00:00Z', detail: { action: 'create-quotation' } }, { layer: 'decision', objectType: 'baojia', actor: 'sales', at: '2026-12-13T01:01:00Z', detail: { decision: 'approve' } }, { layer: 'execution', objectType: 'baojia', actor: '', at: '2026-12-13T01:02:00Z', detail: { changes: [] } }]);
  assert.ok(text.includes('提案'));
  assert.ok(text.includes('决策'));
  assert.ok(text.includes('执行'));
});

test('businessError maps engine errors to Chinese', () => {
  assert.ok(businessError(new PermissionError('x cannot approve y')).includes('没有批准该动作的权限'));
  assert.ok(businessError(new ValidationError('candidate has no evidence')).includes('缺少数据依据'));
  assert.ok(businessError(new StateError('cannot revoke from pending')).includes('当前状态不允许此操作'));
  assert.ok(businessError(new Error('no such action: foo')).includes('本体中没有这个动作'));
});
test('formatDefinitionSubmit reports count and validation problems', () => {
  const text = formatDefinitionSubmit({ proposed_ids: ['a', 'b'], outcome: 'rejected', errors: ['evidence-required: a'] });
  assert.ok(text.includes('2 条'));
  assert.ok(text.includes('已驳回'));
  assert.ok(text.includes('evidence-required'));
});

test('formatAudit never leaks JSON or English keys', () => {
  const text = formatAudit([
    { layer: 'proposal', objectType: 'baojia', actor: 'agent', at: '2026-12-13T01:00:00Z', detail: { action: 'create-quotation', reasoning: '演示报价创建' } },
    { layer: 'decision', objectType: 'baojia', actor: 'Quinn', at: '2026-12-13T01:01:00Z', detail: { decision: 'approve' } },
    { layer: 'execution', objectType: 'baojia', actor: '', at: '2026-12-13T01:02:00Z', detail: { changes: [{ fn: 'create-instance', objectType: 'baojia', id: 'auto-1' }] } },
  ]);
  assert.ok(!text.includes('{') && !text.includes('JSON') && !text.includes('objectType') && !text.includes('changes'));
  assert.ok(text.includes('演示报价创建'));
  assert.ok(text.includes('批准'));
  assert.ok(text.includes('创建了 baojia 实例 auto-1'));
});

test('formatSubmit includes business result of execution', () => {
  const text = formatSubmit({ candidate_id: 'c1', outcome: 'allowed-once', status: 'approved', execution: 'succeeded', changes: [{ fn: 'create-instance', objectType: 'baojia', id: 'auto-9' }] }, { amount: '100.00' });
  assert.ok(text.includes('创建了 baojia 实例 auto-9'));
  assert.ok(text.includes('金额 100.00'));
  assert.ok(!text.includes('changes'));
});

test('businessError covers requires-evidence and drops raw English', () => {
  assert.ok(businessError(new Error('definition entry k1 requires evidence')).includes('缺少数据依据'));
  assert.ok(businessError(new ValidationError('validation failed: [{"rule":"equals"}]')).includes('校验未通过'));
  const pe = businessError(new PermissionError('actor sales cannot approve create-quotation'));
  assert.ok(!pe.includes('cannot') && !pe.includes('actor'));
});

test('formatAudit renders definition-change decisions and proposal params', () => {
  const text = formatAudit([
    { layer: 'proposal', objectType: 'baojia', actor: 'agent', at: '2026-12-13T01:00:00Z', detail: { action: 'create-quotation', reasoning: '演示报价', params: { amount: '100.00' }, evidence: [{ ref: '订单 SO-1' }] } },
    { layer: 'decision', objectType: 'ontology', actor: 'Quinn', at: '2026-12-13T01:01:00Z', detail: { before: { name: 'kefu' }, after: { name: 'kefu' } } },
    { layer: 'execution', objectType: 'baojia', actor: '', at: '2026-12-13T01:02:00Z', detail: { changes: [{ fn: 'create-instance', objectType: 'baojia', id: 'auto-1' }], params: { amount: '100.00' } } },
  ]);
  assert.ok(text.includes('金额 100.00'));
  assert.ok(text.includes('订单 SO-1'));
  assert.ok(text.includes('本体定义调整'));
  assert.ok(!text.includes('撤销'));
});
