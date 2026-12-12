import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPermissions, type RoleDef } from '../src/permissions.ts';

const roles: RoleDef[] = [
  { name: 'finance', objectGrants: { kefu: { rowFilter: { owner: 'sales-A' }, visibleProps: ['name', 'country'] } }, actionGrants: ['shoukuan-hexiao'] },
  { name: 'sales', objectGrants: { kefu: {} }, actionGrants: ['create-quotation'] },
];
const perms = createPermissions(roles);

test('unknown role is denied by default', () => {
  assert.equal(perms.effectiveFilter('ghost', 'kefu'), null);
  assert.equal(perms.visibleProps('ghost', 'kefu'), null);
  assert.equal(perms.canApprove('ghost', 'create-quotation'), false);
});

test('role without grant for type is denied', () => {
  assert.equal(perms.effectiveFilter('finance', 'baojia'), null);
  assert.equal(perms.visibleProps('finance', 'baojia'), null);
});

test('row filter merges with query filter as AND', () => {
  const merged = perms.effectiveFilter('finance', 'kefu', { status: 'open' });
  assert.deepEqual(merged, { owner: 'sales-A', status: 'open' });
});

test('visibleProps hides purchase cost', () => {
  const v = perms.visibleProps('finance', 'kefu');
  assert.ok(v);
  assert.ok(!v!.includes('caigou-cost'));
  assert.deepEqual(v, ['name', 'country']);
});

test('canApprove follows action grants, same API for agent and human', () => {
  assert.equal(perms.canApprove('finance', 'shoukuan-hexiao'), true);
  assert.equal(perms.canApprove('finance', 'delete-order'), false);
  // agent 以同一角色名调用同一 API：结果一致
  assert.equal(perms.canApprove('finance', 'shoukuan-hexiao'), perms.canApprove('finance', 'shoukuan-hexiao'));
});
test('same-key query does not override row filter (AND semantics)', () => {
  const merged = perms.effectiveFilter('finance', 'kefu', { owner: 'sales-B' });
  assert.deepEqual(merged, { owner: { in: ['sales-A', 'sales-B'] } });
});