import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDocId } from '../src/ids.ts';

test('nextDocId starts at 1 for empty set', () => {
  assert.equal(nextDocId('SO', []), 'SO-1');
});

test('nextDocId increments past existing numbers', () => {
  assert.equal(nextDocId('SO', ['SO-1', 'SO-2']), 'SO-3');
  assert.equal(nextDocId('SO', ['SO-1', 'SO-5', 'X-9']), 'SO-6');
  assert.equal(nextDocId('INV', ['INV-10', 'INV-2']), 'INV-11');
});