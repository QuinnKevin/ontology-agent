import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatScenarioLoad, formatSubmit, formatQuery, formatRoleSwitch, businessError } from '../src/business-format.js';
import { ValidationError } from '@agent-platform/core';

const LOAD_RESULT = {
  mode: 'load',
  imports: [
    { objectType: 'customer', result: { imported: 2 } },
    { objectType: 'contact', result: { imported: 3 } },
    { objectType: 'product', result: { imported: 4 } },
    { objectType: 'supplier', result: { imported: 2 } },
    { objectType: 'inquiry', result: { imported: 1 } },
  ],
  errors: [],
  ids: Array.from({ length: 24 }),
  outcome: 'allowed-once',
  cleared: true,
};

test('demo script load message matches formatter exactly', () => {
  const text = formatScenarioLoad(LOAD_RESULT);
  assert.equal(text, '场景包已载入:导入客户 2 条、联系人 3 条、产品 4 条、供应商 2 条、询盘 1 条;已提交本体定义候选 24 条(已批准)。');
});

test('demo interlude A blocked message matches formatter exactly', () => {
  const e = new ValidationError('validation failed: [{"rule":"equals","expected":"800.00","actual":"999.00"}]');
  assert.equal(businessError(e), '校验未通过:数值不一致(应为 800.00,实际 999.00)。已阻止提交,请修正后重试。');
});

test('demo reject message matches formatter exactly', () => {
  const text = formatSubmit({ candidate_id: 'c1', outcome: 'rejected', status: 'rejected' }, {});
  assert.equal(text, '候选已提交(已驳回)。');
});

test('demo settle message matches formatter exactly', () => {
  const changes = [{ fn: 'update-instance', objectType: 'order', id: 'SO-1', props: { status: '已结算' } }];
  const text = formatSubmit({ candidate_id: 'c1', outcome: 'allowed-once', status: 'approved', execution: 'succeeded', changes }, { id: 'SO-1' });
  assert.ok(text.includes('更新了订单 SO-1(状态 已结算)'));
});

test('demo verify-payment message matches formatter exactly', () => {
  const changes = [
    { fn: 'update-instance', objectType: 'payment', id: 'PAY-1', props: { status: '已核销' } },
    { fn: 'update-instance', objectType: 'order', id: 'SO-1', props: { status: '已收款' } },
  ];
  const text = formatSubmit({ candidate_id: 'c1', outcome: 'allowed-once', status: 'approved', execution: 'succeeded', changes }, { id: 'PAY-1', order_id: 'SO-1' });
  assert.ok(text.includes('更新了收款 PAY-1(状态 已核销)'));
  assert.ok(text.includes('更新了订单 SO-1(状态 已收款)'));
});

test('demo closing query shows settled status in business terms', () => {
  const text = formatQuery('order', { count: 1, rows: [{ id: 'SO-1', props: { customer_id: 'C-1', quotation_id: 'Q-1', amount: '800.00', incoterm: 'FOB Shanghai', status: '已结算' } }] });
  assert.ok(text.includes('查询「订单」'));
  assert.ok(text.includes('状态 已结算'));
  assert.ok(!text.includes('customer_id') && !text.includes('quotation_id'));
});

test('import mode message lists imported tables in business terms', () => {
  const text = formatScenarioLoad({ mode: 'import', outcome: 'allowed-once', imports: [{ objectType: 'customer', result: { imported: 9 } }, { objectType: 'order', result: { imported: 11 } }], errors: [], ids: [] });
  assert.ok(text.includes('演示数据已导入'));
  assert.ok(text.includes('客户 9 条'));
  assert.ok(text.includes('订单 11 条'));
});

test('role switch message states the new identity', () => {
  const text = formatRoleSwitch({ role: 'finance' });
  assert.ok(text.includes('已切换为'));
  assert.ok(text.includes('财务'));
  assert.ok(!text.includes('finance'));
});

test('load failure message states data untouched', () => {
  const text = formatScenarioLoad({ mode: 'load', imports: [], errors: [{ file: 'customers.csv', reason: '文件缺失' }], ids: [], outcome: 'failed', cleared: false });
  assert.ok(text.includes('载入未完成'));
  assert.ok(text.includes('平台数据未受影响'));
});