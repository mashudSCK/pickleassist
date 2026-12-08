import assert from 'node:assert/strict';
import test from 'node:test';

test('temporary branch-protection check', () => {
  assert.fail('Expected failure for pull-request protection verification.');
});
