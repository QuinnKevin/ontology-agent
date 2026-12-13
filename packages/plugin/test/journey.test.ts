import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OntologyService } from '../src/service.js';
import { PermissionError, ValidationError } from '@agent-platform/core';
import { businessError } from '../src/business-format.js';

const REAL_DIR = join(process.cwd(), 'scenario-b2b');
const ROLES: any = [
  { name: 'sales', objectGrants: { customer: {}, product: {}, inquiry: {}, quotation: {}, 'quotation-line': {}, order: {}, 'order-line': {}, shipment: {}, payment: {}, reconciliation: {}, country: {}, currency: {}, incoterm: {}, 'customer-level': {}, 'order-status': {}, 'payment-term': {}, 'product-category': {}, contact: {}, supplier: {}, 'purchase-order': {}, 'packing-list': {}, invoice: {}, expense: {}, document: {} }, actionGrants: ['register-inquiry', 'confirm-inquiry', 'create-quotation', 'confirm-quotation', 'create-order-line', 'create-purchase-order', 'register-stock-progress', 'create-shipment', 'register-actual-shipment', 'create-packing-list', 'register-bl', 'register-contact', 'register-supplier', 'register-document', 'extend-quotation-validity'] },
  { name: 'manager', objectGrants: { customer: {}, product: {}, inquiry: {}, quotation: {}, 'quotation-line': {}, order: {}, 'order-line': {}, shipment: {}, payment: {}, reconciliation: {}, country: {}, currency: {}, incoterm: {}, 'customer-level': {}, 'order-status': {}, 'payment-term': {}, 'product-category': {}, contact: {}, supplier: {}, 'purchase-order': {}, 'packing-list': {}, invoice: {}, expense: {}, document: {} }, actionGrants: ['create-order', 'amend-order', 'cancel-order'] },
  { name: 'finance', objectGrants: { customer: {}, product: {}, inquiry: {}, quotation: {}, 'quotation-line': {}, order: {}, 'order-line': {}, shipment: {}, payment: {}, reconciliation: {}, country: {}, currency: {}, incoterm: {}, 'customer-level': {}, 'order-status': {}, 'payment-term': {}, 'product-category': {}, contact: {}, supplier: {}, 'purchase-order': {}, 'packing-list': {}, invoice: {}, expense: {}, document: {} }, actionGrants: ['create-invoice', 'register-expense', 'record-payment', 'verify-payment', 'create-reconciliation', 'remind-payment', 'settle-order', 'refund-register'] },
];

const approveExec = async (svc: OntologyService, id: string, role: string) => {
  await svc.approve(id, role);
  const r = await svc.executeCandidate(id);
  assert.equal(r.status, 'succeeded');
};

test('full journey: preset install, approval flow, state machine, audit aggregation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'journey-'));
  try {
    const svc = new OntologyService({ dataDir: dir, roles: ROLES, initialRole: 'sales' });
    // 1. 预置回退路径:清空 + 导入 17 表 + 58 条候选
    const r = await svc.loadScenario(REAL_DIR);
    assert.equal(r.outcome, 'loaded', JSON.stringify(r.errors));
    assert.equal(r.imports.length, 17);
    assert.equal(r.ids.length, 58);
    // 2. 整批批准生效
    const rev = await svc.reviewDefinitions(r.entries.map((e: any) => ({ id: e.id, decision: 'accept' })), 'sales');
    assert.equal(rev.errors.length, 0, JSON.stringify(rev.errors));
    assert.equal(rev.applied.objects.length, 24);
    assert.equal(rev.applied.actions.length, 26);
    // 3. 数据可查(业务字段)
    const customers = await svc.query('customer', {}, 'sales');
    assert.ok(customers.length > 0);
    // 4. 询盘确认
    const i1 = await svc.propose({ action: 'confirm-inquiry', params: { inquiry_id: 'IQ001' }, evidence: [{ ref: 'inquiry:IQ001' }], reasoning: '确认询盘' });
    await approveExec(svc, i1, 'sales');
    const iq = await svc.query('inquiry', {}, 'sales');
    assert.equal(iq.find((x: any) => x.id === 'IQ001')!.props.status, '已确认');
    // 5. 报价(自动编号 Q-1)
    const q1 = await svc.propose({ action: 'create-quotation', params: { customer_id: 'C001', inquiry_id: 'IQ001', total_amount_usd: '56000.00', incoterm_code: 'FOB', payment_term: 'TT_30_70' }, evidence: [{ ref: 'inquiry:IQ001' }], reasoning: '报价 500 台 × 112.00' });
    await approveExec(svc, q1, 'sales');
    const q2 = await svc.propose({ action: 'confirm-quotation', params: { quotation_id: 'Q-1' }, evidence: [{ ref: 'quotation:Q-1' }], reasoning: '确认报价' });
    await approveExec(svc, q2, 'sales');
    // 6. 订单:业务员不能批,主管可以
    const o1 = await svc.propose({ action: 'create-order', params: { quotation_id: 'Q-1', customer_id: 'C001', total_amount_usd: '56000.00', payment_term: 'TT_30_70' }, evidence: [{ ref: 'quotation:Q-1' }], reasoning: '依据报价创建订单' });
    await assert.rejects(() => svc.approve(o1, 'sales'), PermissionError);
    svc.switchRole('manager');
    await approveExec(svc, o1, 'manager');
    const orders = await svc.query('order', {}, 'sales');
    assert.equal(orders.length, 9, JSON.stringify(orders.map((x: any) => x.id)));
    const so1 = orders.find((x: any) => x.id === 'SO-1');
    assert.ok(so1, '自动编号 SO-1 缺失');
    assert.equal(so1.props.status, '已确认');
    // 7. 订单行
    const ol = await svc.propose({ action: 'create-order-line', params: { order_id: 'SO-1', product_id: 'P003', quantity: 500, unit_price_usd: '112.00', line_amount_usd: '56000.00' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '订单行' });
    await approveExec(svc, ol, 'sales');
    // 8. 发票金额校验(插曲 A)+ 财务批准
    await assert.rejects(() => svc.propose({ action: 'create-invoice', params: { order_id: 'SO-1', amount_usd: '999.00' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '错误金额' }), ValidationError);
    svc.switchRole('finance');
    const inv = await svc.propose({ action: 'create-invoice', params: { order_id: 'SO-1', amount_usd: '56000.00', issue_date: '2026-12-13' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '签发发票' });
    await approveExec(svc, inv, 'finance');
    assert.equal((await svc.query('order', {}, 'sales')).find((x: any) => x.id === 'SO-1')!.props.status, '已开票');
    // 9. 收款与核销(自动编号 PY-1)
    const pay = await svc.propose({ action: 'record-payment', params: { order_id: 'SO-1', amount_usd: '56000.00', payment_type: '尾款', client_slip_date: '2026-12-10', bank_credit_date: '2026-12-12' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '收款到账' });
    await approveExec(svc, pay, 'finance');
    const ver = await svc.propose({ action: 'verify-payment', params: { payment_id: 'PY-1', order_id: 'SO-1' }, evidence: [{ ref: 'payment:PY-1' }], reasoning: '核销' });
    await approveExec(svc, ver, 'finance');
    assert.equal((await svc.query('order', {}, 'sales')).find((x: any) => x.id === 'SO-1')!.props.status, '已收款');
    // 10. 结算
    const set = await svc.propose({ action: 'settle-order', params: { order_id: 'SO-1' }, evidence: [{ ref: 'order:SO-1' }], reasoning: '结算' });
    await approveExec(svc, set, 'finance');
    assert.equal((await svc.query('order', {}, 'sales')).find((x: any) => x.id === 'SO-1')!.props.status, '已结算');
    // 11. 审计按订单聚合全史(含受影响对象)
    const rows = await svc.auditQuery({ objectType: 'order', objectId: 'SO-1' });
    assert.ok(rows.some((x: any) => x.objectType === 'invoice'), '缺发票环节记录');
    assert.ok(rows.some((x: any) => x.objectType === 'payment'), '缺收款环节记录');
    assert.ok(rows.some((x: any) => x.objectType === 'order'), '缺订单自身记录');
    // 12. 拦截与权限文案业务化
    const blocked = businessError(new ValidationError('validation failed: [{"rule":"equals","expected":"56000.00","actual":"999.00"}]'));
    assert.ok(blocked.includes('应为 56000.00'));
    assert.ok(!blocked.includes('validation failed'));
    const denied = businessError(new PermissionError('x cannot approve y'));
    assert.ok(denied.includes('请切换身份'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});