import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFixture } from './fixture.mjs';

// The whole registry only exists in a running host, so this reads it from the built one.
test('every command that can ask a person says in words what it would do', async () => {
  const fixture = await createFixture();
  try {
    await fixture.turn(async ({ inventory }) => {
      const { unwordedApprovals } = await inventory();
      assert.deepEqual(unwordedApprovals, [], 'Give these commands approvalCopy or a preview title');
    });
  } finally {
    await fixture.close();
  }
});
