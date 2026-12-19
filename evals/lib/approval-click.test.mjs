import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { buildApp } from './server.mjs';

test('preflight refusal and process spawn failure have distinct codes', async (t) => {
  const dir = await mkdtemp(path.join(process.cwd(), '.eval-spawn-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(buildApp({ repo: path.join(dir, 'missing'), logFile: path.join(dir, 'build.log'), timeoutMs: 2000 }),
    { code: 'EVAL_HOST_SPAWN_FAILED' });
  const { preflightError } = await import('./outcome.mjs');
  const cause = new Error('Fixture missing.');
  const error = preflightError('Fixture missing.', cause);
  assert.equal(error.code, 'EVAL_PREFLIGHT_FAILED');
  assert.equal(error.cause, cause);
});

function throwingControl(cause) {
  return { click: async () => { throw cause; }, isEnabled: async () => true };
}

test('an uncoded approval timeout with the same card pending has a stable code', async () => {
  const { clickApproval } = await import('./drive.mjs');
  const cause = new Error('Timed out waiting for click.');
  const pending = { cardId: 'test-card' };
  await assert.rejects(clickApproval({ control: throwingControl(cause), pending, readPending: async () => pending }),
    { code: 'EVAL_APPROVAL_CLICK_TIMEOUT', cause });
});

test('a timed-out click that already delivered never resubmits', async () => {
  const { clickApproval } = await import('./drive.mjs');
  let deliveries = 0;
  const via = await clickApproval({
    control: throwingControl(new Error('Timed out waiting for click.')),
    pending: { cardId: 'test-card' },
    readPending: async () => null,
    fallback: () => 'synthetic decision',
    deliver: async () => { deliveries++; },
  });
  assert.equal(via, 'button');
  assert.equal(deliveries, 0);
});
