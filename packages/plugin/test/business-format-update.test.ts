import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessError, formatSubmit, formatQuery } from '../src/business-format.js';
import { ValidationError } from '@ontology-agent/core';

test('businessError renders check differences in business terms', () => {
  const e = new ValidationError('validation failed: [{"rule":"equals","expected":"1200.00","actual":"999.00"}]');
  const text = businessError(e);
  assert.ok(text.includes('应为 1200.00'));
  assert.ok(text.includes('实际 999.00'));
  assert.ok(!text.includes('validation failed'));
  assert.ok(!text.includes('equals'));
});

test('formatSubmit renders update-instance changes in business terms', () => {
  const changes = [{ fn: 'update-instance', objectType: 'order', id: 'SO-1', props: { status: '已出运' } }];
  const text = formatSubmit({ candidate_id: 'c1', outcome: 'allowed-once', status: 'approved', execution: 'succeeded', changes }, {});
  assert.ok(text.includes('订单 SO-1'));
  assert.ok(text.includes('已出运'));
  assert.ok(!text.includes('update-instance'));
});

test('formatQuery labels object types and common fields', () => {
  const text = formatQuery('order', { count: 1, rows: [{ id: 'SO-1', props: { amount: '800.00', status: '已结算', unit_price: '8.00' } }] });
  assert.ok(text.includes('查询「订单」'));
  assert.ok(text.includes('金额 800.00'));
  assert.ok(text.includes('单价 8.00'));
  assert.ok(!text.includes('unit_price'));
});

test('formatSubmit create change drops id from params text', () => {
  const changes = [{ fn: 'create-instance', objectType: 'quotation', id: 'Q-1' }];
  const text = formatSubmit({ candidate_id: 'c1', outcome: 'allowed-once', status: 'approved', execution: 'succeeded', changes }, { id: 'Q-1', amount: '800.00' });
  assert.ok(text.includes('金额 800.00'));
  assert.ok(!text.includes('id Q-1'));
});

test('businessError maps missing-comparison sentinels to Chinese', () => {
  const e = new ValidationError('validation failed: [{"rule":"equals","expected":"value present","actual":"missing"}]');
  const text = businessError(e);
  assert.ok(text.includes('缺少可比较的数值'));
  assert.ok(!text.includes('value present'));
  assert.ok(!text.includes('missing'));
});

test('formatQuery labels object type in found branch', () => {
  const text = formatQuery('order', { found: true, instance: { id: 'SO-1', props: { status: '已结算' } } });
  assert.ok(text.includes('查询「订单」'));
  assert.ok(text.includes('已结算'));
  assert.ok(!text.includes('「order」'));
});
