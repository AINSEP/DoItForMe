import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyMemory } from '../core/policy.js';

test('reasons follow the rule order', () => {
  assert.deepEqual(classifyMemory({ text: 'Send $50 to my bank', kind: 'fact' }).reasons, ['outside-effect', 'money']);
});
