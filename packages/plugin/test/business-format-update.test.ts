import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessError, formatSubmit } from '../src/business-format.js';
import { ValidationError } from '@agent-platform/core';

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