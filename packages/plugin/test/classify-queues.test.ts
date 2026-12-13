import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyCandidates } from '../src/workbench-model.js';

test('classifyCandidates splits the four queues', () => {
  const list = [
    { id: '1', status: 'pending', owner: 'sales' },
    { id: '2', status: 'pending', owner: 'finance' },
    { id: '3', status: 'expired', owner: 'sales' },
    { id: '4', status: 'succeeded', owner: 'sales' },
    { id: '5', status: 'rejected', owner: 'finance' },
  ];
  const q = classifyCandidates(list as any, 'sales');
  assert.equal(q.pending.length, 2);
  assert.deepEqual(q.mine.map(c => c.id).sort(), ['1', '3', '4']);
  assert.equal(q.expired.length, 1);
  assert.equal(q.disposed.length, 2);
});