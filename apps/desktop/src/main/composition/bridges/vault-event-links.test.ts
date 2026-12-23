import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { verifyEventSignature } from '@difm/tasks/adapters';
import { activeEventKeys } from './vault-event-links.ts';

void test('the previous secret verifies during overlap and expires at the deadline', () => {
  const body = Buffer.from('{}');
  const previous = 'previous-fixture';
  const signature = 'sha256=' + createHmac('sha256', previous).update(body).digest('hex');
  const state = { current: 'current-fixture', previous, expiresAt: 100 };
  const verify = (now: number) => verifyEventSignature({ profile: 'github', body,
    proof: { github: { signature } }, keys: activeEventKeys(state, 'github', now), now });
  assert.ok(verify(99));
  assert.equal(verify(100), undefined);
});
