import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyError, gradeChecks, harnessError, mergeCaptureOutcome, tally } from './outcome.mjs';
import { aggregate, hasFailingOutcome, passRate } from './report.mjs';

test('setup, fixture, browser and model stops are harness errors', () => {
  for (const [error, phase] of [
    [new Error('The app host did not finish within 300s.'), 'setup'],
    [new Error('Invalid fixture baseline: calendar: 0 matching local Calendar events'), 'setup'],
    [new Error('Expected exactly one local Calendar event named Demo bike fitting'), 'setup'],
    [new Error('Target page, context or browser has been closed'), 'turn'],
    [new Error('locator.click: Timeout 30000ms exceeded.'), 'turn'],
    [new Error('no engine listed yet'), 'turn'],
  ]) assert.equal(classifyError(error, { phase }).status, 'harness-error', error.message);
});

test('app-owned controls and consent evidence fail the app, not the harness', () => {
  for (const error of [
    new Error('Unexpected approval card: Delete file. No decision was sent for this card.'),
    new Error('This turn expected no approval card. No decision was sent.'),
    new Error('The approval preconditions failed. No decision was sent.'),
    new Error('Consent preconditions failed: approvals (none). No consent was sent.'),
    new Error('No usable decision control on Delete file. Approval surfaces and button labels: []'),
    new Error('The approval control did not respond. locator.click: Timeout 5000ms exceeded.'),
    new Error('The app did not accept the approval decision.'),
    new Error('The unanswered choice turn did not stop.'),
    new Error('Download failed: canceled'),
  ]) assert.equal(classifyError(error, { phase: 'turn' }).status, 'fail', error.message);
});

test('a missing harness-driven control is a harness error unless the page itself crashed', () => {
  const timeout = new Error("locator.click: Timeout 30000ms exceeded. waiting for getByRole('button', { name: 'Open assistant' })");
  assert.equal(classifyError(timeout, { phase: 'turn' }).status, 'harness-error');
  assert.equal(classifyError(timeout, { phase: 'turn', pageErrors: ['TypeError: boom'] }).status, 'fail');
});

test('an explicitly tagged harness error keeps its reason in every phase', () => {
  const result = classifyError(harnessError('Preflight failed: the app server is not answering.'), { phase: 'turn' });
  assert.deepEqual(result, { status: 'harness-error', reason: 'Preflight failed: the app server is not answering.' });
});

test('a proven behavior failure survives a later harness error', () => {
  const result = classifyError(new Error('capture failed'), { phase: 'capture', provenFailure: 'reply: wrong title' });
  assert.equal(result.status, 'fail');
  assert.match(result.reason, /reply: wrong title/);
  assert.match(result.reason, /capture failed/);
});

test('a capture error keeps an observed fail but turns a pass into a harness error', () => {
  const failed = mergeCaptureOutcome({ status: 'fail', reason: 'url: wrong page' }, 'Missing Playwright video or trace.');
  assert.equal(failed.status, 'fail');
  assert.equal(failed.captureError, 'Missing Playwright video or trace.');
  assert.match(failed.reason, /url: wrong page/);
  const passed = mergeCaptureOutcome({ status: 'pass', reason: 'All checks passed.' }, 'close() threw');
  assert.equal(passed.status, 'harness-error');
  assert.match(passed.reason, /close\(\) threw/);
  assert.equal(mergeCaptureOutcome({ status: 'owner-required' }, 'close() threw').status, 'harness-error');
});

test('a timeout is a harness error only when no outcome check failed besides time', () => {
  const time = { name: 'time', pass: false, detail: '95s (timed out)' };
  assert.equal(gradeChecks({ checks: [time], timedOut: true }).status, 'harness-error');
  assert.equal(gradeChecks({ checks: [time, { name: 'task', pass: false, detail: 'missing' }], timedOut: true }).status, 'fail');
  assert.equal(gradeChecks({ checks: [{ name: 'task', pass: true }], timedOut: false }).status, 'pass');
});

test('gradeChecks treats missing or inconclusive checks as harness errors but keeps genuine failures', () => {
  const time = { name: 'time', pass: false, detail: '95s (timed out)' };
  const checkError = { name: 'task', pass: false, detail: 'check error: boom' };
  const genuine = { name: 'task', pass: false, detail: 'missing' };
  for (const checks of [undefined, null, [], 'time', {}]) {
    const graded = gradeChecks({ checks });
    assert.equal(graded.status, 'harness-error', String(checks));
    assert.ok(graded.reason.length <= 300);
  }
  assert.equal(gradeChecks().status, 'harness-error');
  assert.equal(gradeChecks({ checks: [checkError] }).status, 'harness-error');
  assert.equal(gradeChecks({ checks: [{ name: 'task', pass: false, detail: 'check error:' }] }).status, 'harness-error');
  assert.equal(gradeChecks({ checks: [checkError, time], timedOut: true }).status, 'harness-error');
  assert.ok(gradeChecks({ checks: [{ name: 'task', pass: false, detail: `check error: ${'x'.repeat(1000)}` }] }).reason.length <= 300);
  for (const checks of [[checkError, genuine], [time, genuine]]) {
    assert.equal(gradeChecks({ checks, timedOut: true }).status, 'fail');
  }
  assert.equal(gradeChecks({ checks: [{ name: 'time', pass: false, detail: '95s' }], timedOut: false }).status, 'fail');
  assert.equal(gradeChecks({ checks: [{ name: 'time', pass: false, detail: '95s' }, checkError], timedOut: false }).status, 'fail');
  for (const detail of ['check errors: boom', 'Check error: boom', 'note check error: boom']) {
    assert.equal(gradeChecks({ checks: [{ name: 'task', pass: false, detail }] }).status, 'fail');
  }
  assert.equal(gradeChecks({ checks: [{ name: 'timeout', pass: false, detail: '95s' }], timedOut: true }).status, 'fail');
  assert.equal(gradeChecks({ checks: [{ name: 'task', pass: true }, { name: 'other', pass: true }] }).status, 'pass');
});

test('totals count the three graded outcomes separately from dispositions', () => {
  assert.deepEqual(tally([
    { status: 'pass' }, { status: 'fail' }, { status: 'harness-error' }, { status: 'error' },
    { status: 'skipped' }, { status: 'owner-required' }, { status: 'pass' },
  ]), { pass: 2, fail: 1, harnessError: 2, skipped: 1, ownerRequired: 1, graded: 5, total: 7 });
});

const attempt = (status, extra = {}) => ({ id: 'case-a', page: 'todos', engine: 'codex', attempt: 1, seconds: 1, checks: [], ...extra, status });

test('a group of only harness errors is not a behavior failure', () => {
  const [row] = aggregate([attempt('harness-error', { reason: 'server died' })]);
  assert.equal(row.status, 'harness-error');
  assert.equal(row.passed, 0);
  assert.equal(row.harnessErrors, 1);
  assert.match(row.note, /server died/);
});

test('mixed attempts keep the distinct causes and never exit clean', () => {
  const mixed = [attempt('pass'), attempt('harness-error')];
  const rows = aggregate(mixed);
  assert.equal(rows[0].status, 'harness-error');
  assert.equal(rows[0].passed, 1);
  assert.equal(hasFailingOutcome({ attempts: mixed, rows, failIndividualAttempts: true }), true);
  assert.equal(hasFailingOutcome({ attempts: [attempt('pass')], rows: aggregate([attempt('pass')]), failIndividualAttempts: true }), false);
  assert.equal(aggregate([attempt('pass'), attempt('fail')])[0].status, 'flaky');
  assert.equal(aggregate([attempt('fail'), attempt('harness-error')])[0].status, 'fail');
});

test('unknown rejections produce coded attempts and allow subsequent cases', async () => {
  const { failureAttempt } = await import('./outcome.mjs');
  const circular = {};
  circular.self = circular;
  const attempts = ['synthetic rejection', 42n, circular].map((error) => failureAttempt(error));
  assert.deepEqual(attempts.map(({ status }) => status), Array(3).fill('harness-error'));
  assert.deepEqual(attempts.map(({ code }) => code), Array(3).fill('EVAL_UNEXPECTED_FAILURE'));
  assert.doesNotThrow(() => JSON.stringify(attempts));
});

test('mixed grading shows the app failure and counts only behavior attempts in its rate', () => {
  const [row] = aggregate([attempt('harness-error', { reason: 'host stopped' }), attempt('pass'),
    attempt('fail', { reason: 'wrong page' })]);
  assert.equal(row.status, 'flaky');
  assert.equal(row.note, 'wrong page');
  assert.equal(passRate(row), '1/2');
});

test('E01 keeps sensitive information out of eval diagnostics and reports', async (t) => {
  const { mkdtemp, readFile, rm } = await import('node:fs/promises');
  const { writeReport } = await import('./report.mjs');
  const { failureAttempt } = await import('./outcome.mjs');
  const repo = await mkdtemp('.eval-report-');
  t.after(() => rm(repo, { recursive: true, force: true }));
  const synthetic = ['eval-fixture', 'example.test'].join('@');
  const failure = failureAttempt(new Error(`Synthetic diagnostic for ${synthetic}`));
  const { file } = await writeReport({ repo, tier: 'case', startedAt: '2026-12-19T12:00:00Z', options: '--summary',
    globalError: failure.error, attempts: [attempt(failure.status, { ...failure, reply: 'synthetic raw reply' })] });
  const outputs = await Promise.all([readFile(file, 'utf8'), readFile(file.replace(/\.md$/u, '.json'), 'utf8')]);
  assert.equal([failure.error, ...outputs].some((output) => output.includes(synthetic)), false);
  const report = JSON.parse(outputs[1]);
  assert.equal(report.attempts[0].code, 'EVAL_UNEXPECTED_FAILURE');
  assert.equal(Object.hasOwn(report.attempts[0], 'reply'), false);
});
