import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  admission, behaviorVerdict, classifyReceipt, compatibilityExit, countsForPassRate,
  dispatchEvidence, hostReadiness, policyAdmission, preserveBehavior, stopOutcome, turnRecord,
} from './compatibility.mjs';

// One synthetic cold/warm fixture. The cold turn starts a native session; the warm
// turn resumes the same session, so only its own app run, turn and user parent count.
const session = '11111111-1111-4111-8111-111111111111';
const requested = { provider: 'subq', model: 'subq-savant-1.4' };
const identity = (turn) => ({ appRunId: `run-${turn}`, turnId: `turn-${turn}`, nativeSessionId: session, userParentId: `user-${turn}` });
const cold = identity('cold');
const warm = identity('warm');
const receipt = (turn, overrides = {}) => ({ source: 'jini-inbox', ...identity(turn), provider: 'subq', model: 'subq-savant-1.4',
  completed: true, output: 'startup check', final: true, ...overrides });
const intent = { executableFamily: 'opencode', model: 'subq/subq-savant-1.4' };
const launched = { executableFamily: 'opencode', cliVersion: '1.18.31', argv: ['run', '--model', 'subq/subq-savant-1.4'],
  spawn: 'observed', exit: 'observed', stop: 'observed' };
const says = (text) => (value) => value.includes(text);
const healthyHost = { status: 204 };
const configuredOpenCode = { allowed: true, engine: 'opencode', model: 'subq/subq-savant-1.4', configuredModels: ['subq/subq-savant-1.4'] };
const trustedSources = ['jini-inbox', 'jini-model-event'];

test('cold: an HTTP 500 is a host blocker before dispatch, receipt or behavior', () => {
  const gate = admission({ host: { status: 500 }, policy: configuredOpenCode });
  assert.equal(gate.ok, false);
  assert.equal(gate.stage, 'host');
  assert.equal(gate.reason.code, 'host_http_error');
  assert.equal(gate.dispatch, 'unobserved');
  assert.equal(gate.receipt, 'unobserved');
  assert.equal(gate.behavior, 'unobserved');
  const record = turnRecord({ host: { status: 500 }, policy: configuredOpenCode,
    dispatch: { status: 'observed' }, receipt: { status: 'exact' }, behavior: { status: 'pass' } });
  assert.equal(record.compatibility, 'blocked');
  assert.equal(record.behavior, 'unobserved');
  assert.equal(countsForPassRate(record), false);
  assert.equal(compatibilityExit({ required: true, compatibility: record.compatibility }), 1);
});

test('a redirect or an absent response is not readiness; only 2xx is', () => {
  assert.equal(hostReadiness({ status: 302 }).reason.code, 'host_redirect');
  assert.equal(hostReadiness({}).reason.code, 'host_unreachable');
  assert.equal(hostReadiness({ status: 404 }).reason.code, 'host_http_error');
  assert.equal(hostReadiness({ status: 200 }).ok, true);
  assert.equal(hostReadiness({ status: 204 }).ok, true);
});

test('cold: a denied OpenCode picker choice is a policy blocker with zero launches', () => {
  const gate = admission({ host: healthyHost, policy: { allowed: true, engine: 'opencode', model: 'opencode/beam-free' } });
  assert.equal(gate.ok, false);
  assert.equal(gate.stage, 'policy');
  assert.equal(gate.reason.code, 'model_unconfigured');
  assert.equal(gate.dispatch, 'unobserved');
  assert.equal(policyAdmission({ allowed: false, engine: 'codex' }).reason.code, 'policy_denied');
  assert.equal(policyAdmission({ allowed: true, engine: 'opencode', model: 'configured/demo', configuredModels: ['configured/demo'] }).ok, true);
});

test('policyAdmission requires strict permission, a canonical engine and an explicit configured model', () => {
  const base = { allowed: true, engine: 'opencode', model: 'subq/subq-savant-1.4', configuredModels: ['subq/subq-savant-1.4'] };
  assert.equal(policyAdmission(base).ok, true);
  assert.equal(policyAdmission({ allowed: true, engine: 'codex' }).ok, true);
  for (const allowed of [undefined, false, 'true', 1]) {
    assert.equal(policyAdmission({ ...base, allowed }).reason.code, 'policy_denied', String(allowed));
  }
  for (const engine of [undefined, '', '   ', ' opencode ', 'OpenCode', 'OPENCODE']) {
    assert.equal(policyAdmission({ ...base, engine }).reason.code, 'policy_denied', String(engine));
  }
  for (const configuredModels of [undefined, null, 'subq/subq-savant-1.4', {}, []]) {
    assert.equal(policyAdmission({ ...base, configuredModels }).reason.code, 'model_unconfigured', String(configuredModels));
  }
  assert.equal(policyAdmission({ ...base, configuredModels: ['other/model'] }).reason.code, 'model_unconfigured');
  assert.equal(policyAdmission({ ...base, model: 0, configuredModels: [0] }).reason.code, 'model_unconfigured');
  for (const model of ['', 'subq/beam-free', 'subq/model-free', 'noslash', 'a/b/c', 'a b/c', '/model', 'provider/']) {
    assert.equal(policyAdmission({ ...base, model, configuredModels: [model] }).reason.code, 'model_unconfigured', model);
  }
});

test('host precedence and policy blockers keep downstream stages unobserved despite successful evidence', () => {
  const hostBlocked = admission({ host: { status: 500 }, policy: { allowed: false, engine: 'codex' } });
  assert.equal(hostBlocked.stage, 'host');
  assert.equal(hostBlocked.reason.code, 'host_http_error');
  assert.equal(hostBlocked.dispatch, 'unobserved');
  assert.equal(hostBlocked.receipt, 'unobserved');
  assert.equal(hostBlocked.behavior, 'unobserved');

  const denied = { allowed: false, engine: 'opencode', model: 'subq/subq-savant-1.4', configuredModels: ['subq/subq-savant-1.4'] };
  const policyBlocked = admission({ host: healthyHost, policy: denied });
  assert.equal(policyBlocked.stage, 'policy');
  assert.equal(policyBlocked.reason.code, 'policy_denied');
  assert.equal(policyBlocked.dispatch, 'unobserved');
  assert.equal(policyBlocked.receipt, 'unobserved');
  assert.equal(policyBlocked.behavior, 'unobserved');

  const record = turnRecord({ host: healthyHost, policy: denied,
    dispatch: { status: 'observed', settlement: 'verified' }, receipt: { status: 'exact' }, behavior: { status: 'pass' } });
  assert.equal(record.compatibility, 'blocked');
  assert.equal(record.dispatch, 'unobserved');
  assert.equal(record.receipt, 'unobserved');
  assert.equal(record.behavior, 'unobserved');
  assert.equal(countsForPassRate(record), false);
  assert.equal(compatibilityExit({ required: true, compatibility: record.compatibility }), 1);
});

test('cold: exact argv and completed output without observed identity cannot prove compatibility', () => {
  const dispatch = dispatchEvidence({ intent, observed: launched });
  assert.equal(dispatch.status, 'observed');
  assert.equal(dispatch.settlement, 'verified');
  const classified = classifyReceipt({ expected: cold, requested, receipts: [receipt('cold', { provider: undefined, model: undefined })], approvedSources: trustedSources });
  assert.equal(classified.status, 'missing');
  const behavior = behaviorVerdict({ assertion: says('startup check'), completedOutput: 'startup check' });
  assert.equal(behavior.status, 'pass');
  const record = turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch, receipt: classified, behavior });
  assert.equal(record.compatibility, 'missing');
  assert.equal(record.behavior, 'pass');
  assert.equal(compatibilityExit({ required: true, compatibility: record.compatibility }), 1);
  assert.equal(countsForPassRate(record), true);
});

test('a picker label or starting_model is not a receipt and unapproved provenance is rejected', () => {
  const labelled = classifyReceipt({ expected: cold, requested, receipts: [receipt('cold', { source: 'picker-label' })], approvedSources: trustedSources });
  assert.equal(labelled.status, 'missing');
  assert.equal(labelled.reason.code, 'receipt_missing');
});

test('a mismatched receipt never becomes exact', () => {
  const classified = classifyReceipt({ expected: cold, requested, receipts: [receipt('cold', { provider: 'other', model: 'different' })], approvedSources: trustedSources });
  assert.equal(classified.status, 'mismatched');
  assert.deepEqual(classified.observed, { provider: 'other', model: 'different' });
  assert.equal(turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch: dispatchEvidence({ intent, observed: launched }), receipt: classified }).compatibility, 'mismatched');
});

test('warm: an earlier cold dispatch, parent or completion cannot satisfy the resumed turn', () => {
  const earlier = classifyReceipt({ expected: warm, requested, receipts: [receipt('cold')], approvedSources: trustedSources });
  assert.equal(earlier.status, 'missing');
  assert.match(earlier.reason.detail, /earlier turn/u);
  const wrongParent = classifyReceipt({ expected: warm, requested, receipts: [{ ...receipt('warm'), userParentId: cold.userParentId }], approvedSources: trustedSources });
  assert.equal(wrongParent.status, 'missing');
  assert.match(wrongParent.reason.detail, /stale or wrong user parent/u);
  const exact = classifyReceipt({ expected: warm, requested, receipts: [receipt('warm')], approvedSources: trustedSources });
  assert.equal(exact.status, 'exact');
});

test('equivalent duplicate evidence dedupes, but competing final receipts are ambiguous', () => {
  const duplicate = classifyReceipt({ expected: cold, requested,
    receipts: [receipt('cold'), receipt('cold', { source: 'jini-model-event' })], approvedSources: trustedSources });
  assert.equal(duplicate.status, 'exact');
  assert.deepEqual(duplicate.provenance, ['jini-inbox', 'jini-model-event']);
  const competing = classifyReceipt({ expected: cold, requested,
    receipts: [receipt('cold'), receipt('cold', { source: 'jini-model-event', model: 'other-model' })], approvedSources: trustedSources });
  assert.equal(competing.status, 'ambiguous');
});

test('classifyReceipt requires an explicit nonempty string trust list', () => {
  for (const approvedSources of [undefined, null, 'jini-inbox', [], ['jini-inbox', 5], ['jini-inbox', ''], ['', ' ']]) {
    const classified = classifyReceipt({ expected: cold, requested, receipts: [receipt('cold')], approvedSources });
    assert.equal(classified.status, 'missing', String(approvedSources));
    assert.equal(classified.reason.code, 'receipt_missing', String(approvedSources));
  }
});

test('untrusted or blank sources are filtered before dedupe and never poison trusted evidence', () => {
  const untrustedDuplicate = receipt('cold', { source: 'picker-label' });
  const untrustedConflict = receipt('cold', { source: 'other', model: 'other-model' });
  const mixed = classifyReceipt({ expected: cold, requested,
    receipts: [receipt('cold'), untrustedDuplicate, untrustedConflict], approvedSources: trustedSources });
  assert.equal(mixed.status, 'exact');
  assert.deepEqual(mixed.provenance, ['jini-inbox']);

  const noneTrusted = classifyReceipt({ expected: cold, requested,
    receipts: [untrustedDuplicate, untrustedConflict, receipt('cold', { source: '  ' })], approvedSources: trustedSources });
  assert.equal(noneTrusted.status, 'missing');
  assert.equal(noneTrusted.reason.code, 'receipt_missing');

  const modelEvent = classifyReceipt({ expected: cold, requested,
    receipts: [receipt('cold', { source: 'jini-model-event' })], approvedSources: trustedSources });
  assert.equal(modelEvent.status, 'exact');
  assert.deepEqual(modelEvent.provenance, ['jini-model-event']);
});

test('an incomplete dispatch leaves the receipt unobserved', () => {
  const dispatch = dispatchEvidence({ intent, observed: { ...launched, exit: 'missing' } });
  assert.equal(dispatch.status, 'incomplete');
  const record = turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch, receipt: { status: 'exact' } });
  assert.equal(record.receipt, 'unobserved');
  assert.equal(record.compatibility, 'missing');
  assert.equal(dispatchEvidence({ intent, observed: { ...launched, cliVersion: undefined } }).status, 'missing');
  assert.equal(dispatchEvidence({ intent, observed: { ...launched, executableFamily: 'claude' } }).status, 'missing');
});

test('a receipt needs an observed dispatch with verified settlement; behavior failure stays proven', () => {
  const cases = [
    { dispatch: dispatchEvidence({ intent }), status: 'missing', settlement: 'missing', code: 'dispatch_missing' },
    { dispatch: dispatchEvidence({ intent, observed: { ...launched, stop: 'requested' } }), status: 'observed', settlement: 'unverified', code: 'dispatch_incomplete' },
  ];
  for (const { dispatch, status, settlement, code } of cases) {
    const record = turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch, receipt: { status: 'exact' }, behavior: { status: 'fail' } });
    assert.equal(record.dispatch, status);
    assert.equal(record.settlement, settlement);
    assert.equal(record.reason.code, code);
    assert.equal(record.receipt, 'unobserved');
    assert.equal(record.compatibility, 'missing');
    assert.equal(record.behavior, 'fail');
    assert.equal(countsForPassRate(record), true);
    assert.equal(compatibilityExit({ required: true, compatibility: record.compatibility }), 1);
  }
});

test('dispatch needs one exact model flag before -- and a nonblank exact family', () => {
  const status = (argv, observed = {}) => dispatchEvidence({ intent, observed: { ...launched, argv, ...observed } }).status;
  assert.equal(status(['run', '-m', 'subq/subq-savant-1.4']), 'observed');
  assert.equal(status(['run', '--model', 'subq/subq-savant-1.4']), 'observed');
  assert.equal(status(['run', '--model=subq/subq-savant-1.4']), 'observed');
  assert.equal(status(['run', '--model', 'subq/subq-savant-1.4', '--', '--model', 'subq/other']), 'observed');
  for (const argv of [
    ['run'],
    ['run', '--model'],
    ['run', '-m'],
    ['run', '--model', ''],
    ['run', '--model='],
    ['run', '--model', '   '],
    ['run', '--model', '--'],
    ['run', '--model', 'subq/other'],
    ['run', '--model', 'subq/subq-savant-1.4', '--model', 'subq/subq-savant-1.4'],
    ['run', '--model', 'subq/subq-savant-1.4', '-m', 'subq/other'],
    ['run', '--', '--model', 'subq/subq-savant-1.4'],
  ]) assert.equal(status(argv), 'incomplete', argv.join(' '));

  for (const executableFamily of [undefined, '', '   ']) {
    assert.equal(status(['run', '--model', 'subq/subq-savant-1.4'], { executableFamily }), 'missing');
  }
  assert.equal(dispatchEvidence({ intent: { ...intent, executableFamily: '' }, observed: { ...launched, executableFamily: '' } }).status, 'missing');

  const invalid = dispatchEvidence({ intent, observed: { ...launched, argv: ['run', '--model', 'subq/other'] } });
  assert.equal(invalid.status, 'incomplete');
  const record = turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch: invalid, receipt: { status: 'exact' } });
  assert.equal(record.receipt, 'unobserved');
  assert.equal(record.compatibility, 'missing');
});

test('an exact completed receipt keeps each reply verdict separate from model identity', () => {
  for (const [assertion, verdict] of [[says('startup check'), 'pass'], [says('never said'), 'fail']]) {
    const classified = classifyReceipt({ expected: cold, requested, receipts: [receipt('cold')], approvedSources: trustedSources });
    const behavior = behaviorVerdict({ assertion, completedOutput: classified.completedOutput });
    const record = turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch: dispatchEvidence({ intent, observed: launched }), receipt: classified, behavior });
    assert.equal(record.compatibility, 'exact');
    assert.equal(record.behavior, verdict);
    assert.equal(compatibilityExit({ required: true, compatibility: record.compatibility }), 0);
    assert.equal(countsForPassRate(record), true);
  }
});

test('a missing receipt can coexist with a valid reply, and a blank reply is not an app regression', () => {
  const valid = behaviorVerdict({ assertion: says('startup check'), completedOutput: 'startup check' });
  const record = turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch: dispatchEvidence({ intent, observed: launched }),
    receipt: { status: 'missing' }, behavior: valid });
  assert.equal(record.compatibility, 'missing');
  assert.equal(record.behavior, 'pass');
  assert.equal(compatibilityExit({ required: true, compatibility: record.compatibility }), 1);

  const blank = behaviorVerdict({ assertion: says('startup check'), completedOutput: '' });
  assert.equal(blank.status, 'unobserved');
  const ungraded = turnRecord({ host: healthyHost, policy: configuredOpenCode, dispatch: { status: 'missing' }, receipt: { status: 'missing' }, behavior: blank });
  assert.equal(ungraded.behavior, 'unobserved');
  assert.equal(countsForPassRate(ungraded), false);
});

test('a proven behavior failure survives a later capture failure; an unverified stop is infrastructure', () => {
  assert.equal(preserveBehavior({ behavior: 'fail', capture: 'failed' }), 'fail');
  assert.equal(preserveBehavior({ behavior: 'pass', capture: 'failed' }), 'pass');
  assert.equal(preserveBehavior({ behavior: 'unobserved', capture: 'failed' }), 'infrastructure');
  assert.equal(stopOutcome({ requested: true, verified: false }), 'infrastructure');
  assert.equal(stopOutcome({ requested: true, verified: true }), 'verified');
  const unverified = dispatchEvidence({ intent, observed: { ...launched, stop: 'requested' } });
  assert.equal(unverified.status, 'observed');
  assert.equal(unverified.settlement, 'unverified');
  assert.equal(unverified.reason.code, 'dispatch_incomplete');
});

test('only nonblank string evidence is positive for a receipt or behavior', () => {
  const outputs = [0, false, { text: 'startup check' }, ['startup check'], '', '   ', null, undefined];
  let invoked = 0;
  const assertion = () => { invoked++; return true; };
  for (const output of outputs) {
    const classified = classifyReceipt({ expected: cold, requested, receipts: [receipt('cold', { output })], approvedSources: trustedSources });
    assert.equal(classified.status, 'missing');
    assert.equal(classified.reason.code, 'receipt_missing');
    assert.deepEqual(behaviorVerdict({ assertion, completedOutput: output }), { status: 'unobserved', pass: undefined });
  }
  assert.equal(invoked, 0);
  assert.equal(classifyReceipt({ expected: cold, requested, receipts: [receipt('cold')], approvedSources: trustedSources }).status, 'exact');
  assert.equal(behaviorVerdict({ assertion: says('startup check'), completedOutput: 'startup check' }).status, 'pass');
});

test('compatibilityExit is 1 only when a required turn is not exact; opt-out always exits 0', () => {
  const cases = [
    [{ required: true, compatibility: 'exact' }, 0],
    [{ required: true, compatibility: 'missing' }, 1],
    [{ required: true, compatibility: 'mismatched' }, 1],
    [{ required: true, compatibility: 'ambiguous' }, 1],
    [{ required: true, compatibility: 'blocked' }, 1],
    [{ required: false, compatibility: 'exact' }, 0],
    [{ required: false, compatibility: 'missing' }, 0],
    [{ required: false, compatibility: 'mismatched' }, 0],
    [{ required: false, compatibility: 'blocked' }, 0],
  ];
  for (const [input, exit] of cases) assert.equal(compatibilityExit(input), exit, JSON.stringify(input));
  assert.equal(compatibilityExit(), 0);
});

test('policy rejects an unsupported lowercase engine', () => {
  assert.equal(policyAdmission({ allowed: true, engine: 'unknown' }).reason.code, 'policy_denied');
});

test('completed replies require synchronous boolean assertions', () => {
  for (const assertion of [undefined, async () => false, () => 'false']) {
    assert.throws(() => behaviorVerdict({ assertion, completedOutput: 'reply' }), { code: 'invalid_behavior_assertion' });
  }
});
