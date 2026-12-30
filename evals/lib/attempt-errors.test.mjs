import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachCaptureError, failureStatus, flagMissingCapture } from './attempt-errors.mjs';
import { ainsepTurnControl } from './ainsep-approval.mjs';
import { resetSession } from './batches.mjs';
import { runChecks } from './checks.mjs';
import { catalogFixtureCheckpointFailure } from './failure.mjs';
import { summarize } from './outcome.mjs';
import { errorMessage } from './redact.mjs';
import { pollApproval } from './turn-approval.mjs';

test('a failed attempt keeps fail through later capture errors; a passed one becomes error', () => {
  const failed = { id: 'task', engine: 'test', status: 'fail', checks: [{ name: 'task', pass: false, detail: 'missing' }], captures: [] };
  flagMissingCapture(failed);
  attachCaptureError(failed, new Error('close failed'));
  assert.equal(failed.status, 'fail');
  assert.equal(failed.captureError, 'Missing Playwright video or trace.; close failed');
  assert.match(summarize([failed]).note, /task: missing.*close failed/u);
  assert.equal(attachCaptureError({ status: 'pass' }, 'close failed').status, 'error');
  const passed = { status: 'pass', captures: [{ file: 'a.webm' }] };
  flagMissingCapture(passed);
  assert.equal(passed.status, 'error');
});

test('a value that is not an Error still gives a message and stops nothing', async () => {
  for (const value of [undefined, null, 7, {}, Object.create(null), '']) assert.match(errorMessage(value), /Non-Error value/u);
  assert.equal(errorMessage('plain rejection'), 'plain rejection');
  assert.equal(errorMessage({ message: 'shaped like an error' }), 'shaped like an error');
  assert.equal(catalogFixtureCheckpointFailure('pptx', null), 'pptx: Non-Error value thrown (null).');
  const reject = async () => { throw null; };
  const leftovers = await resetSession({ host: { command: reject }, app: {}, plugins: [], browserFixture: { reset: reject } });
  assert.ok(leftovers.length && leftovers.every((item) => typeof item === 'string'));
  const [result] = await runChecks({ c: { checks: [{ type: 'browserAudit' }], turns: [] },
    browserFixture: { companion: { auditRows: reject } } });
  assert.match(result.detail, /^check error: Non-Error value/u);
});

const cardState = (extra) => ({ approvals: [], readPending: async () => ({ cardId: 'card-1' }), ...extra });

test('an approval card that appeared unexpectedly is a fail', async () => {
  await assert.rejects(pollApproval(cardState({ forbidApproval: true })), (error) => failureStatus(error) === 'fail');
  // bridge() reads the pending card through page.evaluate.
  const page = { evaluate: async () => ({ cardId: 'card-1' }) };
  const control = ainsepTurnControl({ page, step: {}, approvals: [], forbidApproval: false, since: 0,
    browserFixture: { companion: { duringTurn: async () => false } } });
  await assert.rejects(control.poll(), (error) => failureStatus(error) === 'fail');
});

test('a missing approval card stays an error', () => {
  const control = ainsepTurnControl({ step: { browserApprovals: [{}] }, approvals: [] });
  assert.throws(() => control.finish(), (error) => failureStatus(error) === 'error');
  assert.equal(failureStatus(null), 'error');
});
