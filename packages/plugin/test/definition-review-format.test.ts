import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDefinitionReview, formatDefinitionSubmit } from '../src/business-format.js';

test('definition errors render in business Chinese', () => {
  const t1 = formatDefinitionSubmit({ proposed_ids: ['a'], outcome: 'allowed-once', errors: ['unknown-property-field: payment.payment_type: enum(允许:name/type/required/refType/sourceColumn/displayName/allowedValues)'] });
  assert.ok(t1.includes('enum 不被平台识别'), t1);
  assert.ok(t1.includes('allowedValues'), t1);
  const t2 = formatDefinitionReview({ reviewed: [], errors: ['invalid-check: confirm-inquiry'] });
  assert.ok(t2.includes('校验规则格式不合法'), t2);
  const t3 = formatDefinitionReview({ reviewed: [{ status: 'accepted' }], errors: [] });
  assert.ok(t3.includes('已审核 1 条'), t3);
});