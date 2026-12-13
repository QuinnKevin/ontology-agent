import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatEvidence, resolveEvidence, formatQuery, formatAudit } from '../src/business-format.js';

test('demo-data column names render as Chinese labels', () => {
  const text = formatQuery('order', { count: 1, rows: [{ id: 'SO-1', props: { order_no: 'SO-1', total_amount_usd: '800.00', credit_limit_usd: '100000.00', unit_price_usd: '8.00', hs_code: '761010', payment_term: 'T/T', incoterm_code: 'FOB', customer_level: 'D', source_channel: '平台询盘', deposit_ratio: '30%', balance_amount_usd: '560.00', order_date: '2026-11-20', delivery_date: '2026-12-15', port_of_loading: 'Shanghai', port_of_destination: 'Hamburg', credit_days: 60, gross_weight_kg: 620, volume_cbm: 2.5, container_info: '1x20GP', bl_no: 'BL-1', customs_decl_no: 'CD-1', status: '生产中' } }] });
  for (const zh of ['订单号', '总金额', '信用额度', '单价', 'HS编码', '付款方式', '贸易术语', '客户等级', '来源渠道', '定金比例', '余额', '下单日期', '交期', '装运港', '目的港', '账期天数', '毛重', '体积', '集装箱信息', '提单号', '报关单号', '生产中']) {
    assert.ok(text.includes(zh), '缺标签: ' + zh);
  }
  for (const raw of ['order_no', 'total_amount_usd', 'credit_limit_usd', 'hs_code', 'payment_term']) {
    assert.ok(!text.includes(raw), '泄漏原文键: ' + raw);
  }
});

test('unlabeled keys are dropped from user-facing text', () => {
  const text = formatQuery('order', { count: 1, rows: [{ id: 'SO-1', props: { amount: '800.00', internal_secret: 'x', status: '已结算' } }] });
  assert.ok(text.includes('金额 800.00'));
  assert.ok(!text.includes('internal_secret'));
});

test('formatEvidence resolves structured refs to business text', () => {
  const resolver = (type: string, id: string) => type === 'customer' && id === 'C-1' ? 'ACME Inc.' : null;
  const text = formatEvidence([{ ref: 'customer:C-1' }, { ref: 'order:SO-1' }], resolver);
  assert.ok(text.includes('客户 ACME Inc.'));
  assert.ok(text.includes('order:SO-1'));
  assert.ok(!text.includes('customer:C-1'));
});

test('resolveEvidence awaits instance lookups', async () => {
  const svc: any = { get: async (t: string, id: string) => t === 'customer' && id === 'C-1' ? { id, props: { name: 'ACME Inc.' } } : null };
  const r = await resolveEvidence([{ ref: 'customer:C-1' }, { ref: 'ghost:X' }], svc, 'sales');
  assert.equal(r.get('customer:C-1'), 'ACME Inc.');
  assert.equal(r.get('ghost:X'), undefined);
});

test('audit timestamps render in Asia/Shanghai', () => {
  const text = formatAudit([{ layer: 'proposal', objectType: 'order', actor: 'agent', at: '2026-12-13T10:00:00.000Z', detail: { action: 'create-order' } }]);
  assert.ok(text.includes('18:00'), text);
});

test('audit execution renders affected objects in business terms', () => {
  const text = formatAudit([{ layer: 'execution', objectType: 'invoice', actor: '', at: '2026-12-13T10:00:00.000Z', detail: { changes: [{ fn: 'create-instance', objectType: 'invoice', id: 'INV-1' }], affected: [{ objectType: 'order', id: 'SO-1' }] } }]);
  assert.ok(text.includes('影响对象'));
  assert.ok(text.includes('订单 SO-1'));
});
