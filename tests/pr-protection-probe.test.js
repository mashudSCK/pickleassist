import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleConfig } from '../js/core.js';

test('temporary branch-protection check', () => {
  assert.equal(sampleConfig().teams.length, 14);
});
