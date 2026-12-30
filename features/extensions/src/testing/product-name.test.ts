import { test } from 'node:test';
import { throws } from 'node:assert/strict';
import { fileFailure } from '../adapters/skills/file-policy.ts';

test('a skill file failure names the product the way the app does', () => {
  throws(() => fileFailure(new Error('EACCES')), { message: /^Do It For Me could not access/u });
});
