import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gradeChecks, traceResult } from './outcome.mjs';
import { aggregate, hasFailingOutcome, writeReport } from './report.mjs';

const attempt = (checks, timedOut = false) => ({ id: 'task', engine: 'test', command: 'task.list', seconds: 1, checks,
  navigation: { reached: true, hash: '#/tasks' }, ...gradeChecks({ checks, timedOut }) });
const pass = attempt([{ name: 'destination', pass: true }]);
const fail = attempt([{ name: 'destination', pass: false }]);
const empty = attempt([]);
const timeout = attempt(pass.checks, true);

test('only completed behavior enters denominators and flaky counts', async (t) => {
  const repo = await mkdtemp(join(tmpdir(), 'eval-report-'));
  t.after(() => rm(repo, { recursive: true }));
  const attempts = [pass, fail, empty, timeout, attempt([{ name: 'time', pass: true }]),
    attempt([{ name: 'read', pass: false, detail: 'check error: disconnected' }]), { ...pass, status: 'unverified' }];
  const { rows, file } = await writeReport({ repo, startedAt: '2026-01-01', attempts, options: '', tier: 'case', runDir: repo });
  const [row] = rows;
  assert.deepEqual([row.status, row.passed, row.runs, row.errors, row.unverified], ['flaky', 1, 2, 4, 1]);
  const text = await readFile(file, 'utf8');
  assert.match(text, /FLAKY \| 1\/2 \| 4 \| 1/u);
  assert.match(text, /test \| 1\/2 \(50%\)/u);
  assert.match(text, /task.list \| test .*1\/2 \(50%\)/u);
  assert.equal(text.match(/#\/tasks/gu).length, 2);
  assert.match(text, /## Flaky\s+- task \(test\): 1\/2/u);
  assert.equal(aggregate([pass, timeout])[0].status, 'pass');
  assert.equal(aggregate([empty, timeout])[0].status, 'error');
  assert.ok(hasFailingOutcome({ attempts: [timeout] }));
});

test('trace failure leaves the checks and verdict intact', async () => {
  for (const finished of [pass, fail]) {
    const result = { ...finished, ...await traceResult(async () => { throw new Error('private'); }) };
    assert.equal(result.status, finished.status);
    assert.equal(result.checks, finished.checks);
    assert.match(result.traceError, /write the case trace/u);
    assert.doesNotMatch(result.traceError, /private/u);
  }
});

test('a group with only infrastructure errors has no rate', () => {
  const [row] = aggregate([empty, timeout, attempt([{ name: 'failed-tools', pass: true }, { name: 'time', pass: true }])]);
  assert.deepEqual([row.passed, row.runs, row.errors, row.status], [0, 0, 3, 'error']);
});

test('losing the evidence for a passing row counts as worse and is labelled', async (t) => {
  const repo = await mkdtemp(join(tmpdir(), 'eval-diff-'));
  t.after(() => rm(repo, { recursive: true }));
  const dir = join(repo, 'development', 'evals');
  await mkdir(dir, { recursive: true });
  const before = ['pass', 'flaky', 'fail'].map((status, i) => ({ id: `case-${i}`, engine: 'test', status }));
  await writeFile(join(dir, 'earlier.json'), JSON.stringify({ startedAt: '2025-01-01', tier: 'case', rows: before }));
  const attempts = ['unverified', 'error', 'unverified'].map((status, i) => ({ ...pass, id: `case-${i}`, status }));
  const report = await writeReport({ repo, startedAt: '2026-01-01', attempts, options: '', tier: 'case', runDir: repo });
  assert.equal(report.regressions, 2);
  const text = await readFile(report.file, 'utf8');
  assert.match(text, /REGRESSION \(evidence lost, not a behaviour failure\) case-0/u);
  assert.match(text, /CHANGED case-2/u);
});
