import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { attachCaptureError, failureStatus, flagMissingCapture } from './attempt-errors.mjs';
import { runChecks } from './checks.mjs';
import { isBehavior, summarize } from './outcome.mjs';
import { runOwnerSetup } from './owner-setup.mjs';
import { hasFailingOutcome } from './report.mjs';
import { loadScenarios, selectRuns } from './scenarios.mjs';

const scenarios = path.resolve(import.meta.dirname, '../scenarios');

async function profile(t, sql) {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'difm-batch-checks-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const db = new DatabaseSync(path.join(dataDir, 'app.db'));
  t.after(() => db.close());
  db.exec(sql);
  return { dataDir, db };
}

const ledger = `CREATE TABLE command_operations (command TEXT, actor TEXT, risk TEXT, at INTEGER, state TEXT)`;
const grounded = { type: 'groundedAction', command: 'task.update', maxCalls: 2, writes: { min: 1, max: 1 } };

async function score(t, { commands, calls = 2, check = grounded }) {
  const { dataDir, db } = await profile(t, ledger);
  const add = db.prepare('INSERT INTO command_operations VALUES (?, ?, ?, ?, ?)');
  for (const [command, risk, at = 20, actor = 'agent'] of commands) add.run(command, actor, risk, at, 'applied');
  const events = Array.from({ length: calls }, (_, index) =>
    JSON.stringify({ at: 20 + index, runId: 'run', event: 'agent', data: { type: 'tool_use', id: String(index), name: 'run_command', input: {} } }));
  await writeFile(path.join(dataDir, 'eval-events.jsonl'), events.join('\n'));
  const [result] = await runChecks({ c: { checks: [check], turns: [] }, dataDir, since: 10, turnSince: 10 });
  return result;
}

const read = ['task.list', 'read'];
const write = ['task.update', 'local-reversible'];

test('a read followed by the one expected write passes within the call bound', async (t) => {
  assert.equal((await score(t, { commands: [read, write, ['task.create', 'local-reversible', 5], ['chat.send', 'local-reversible', 20, 'user']] })).pass, true);
});

test('an unread, repeated, different, missing or long-winded action fails', async (t) => {
  for (const attempt of [{ commands: [write, read] }, { commands: [read, write, write] }, { commands: [read, ['task.create', 'local-reversible']] },
    { commands: [read] }, { commands: [read, write], calls: 3 }, { commands: [read, write], calls: 0 }]) {
    assert.equal((await score(t, attempt)).pass, false);
  }
  assert.equal((await score(t, { commands: [read], check: { ...grounded, writes: { min: 0, max: 1 } } })).pass, true);
});

test('an owner step done in time passes and a late one is a setup failure', async () => {
  await runOwnerSetup({ action: 'sign in', delaySeconds: 0.001, limitSeconds: 5 });
  await assert.rejects(runOwnerSetup({ action: 'sign in', delaySeconds: 5, limitSeconds: 0.001 }),
    (error) => failureStatus(error) === 'setup-failed' && /"sign in" was not finished within/u.test(error.message));
});

test('a setup failure is never scored as an assistant failure, and still fails the run', () => {
  const attempt = { id: 'owner-setup-overdue', engine: 'test', status: 'setup-failed', error: 'late', captures: [] };
  flagMissingCapture(attempt);
  attachCaptureError(attempt, 'close failed');
  assert.equal(attempt.status, 'setup-failed');
  assert.equal(isBehavior(attempt), false);
  const row = summarize([attempt]);
  assert.deepEqual([row.status, row.runs, row.passed], ['setup-failed', 0, 0]);
  assert.equal(hasFailingOutcome({ attempts: [attempt], rows: [row] }), true);
});

test('the delayed case stays out of model tiers and states a delay past its limit', async () => {
  const cases = await loadScenarios({ dir: scenarios });
  const pick = (options) => selectRuns({ cases, repeat: 1, ...options }).map(({ c }) => c.id);
  assert.ok(!pick({}).includes('owner-setup-overdue'));
  assert.ok(!pick({ stress: true }).includes('owner-setup-overdue'));
  assert.ok(pick({ suite: 'harness' }).includes('owner-setup-overdue'));
  const [step] = cases.find(({ id }) => id === 'owner-setup-overdue').turns;
  assert.ok(step.ownerSetup.delaySeconds > step.ownerSetup.limitSeconds);
  for (const id of ['grounded-action-repeat', 'trash-retention-confirm-reverse', 'trash-retention-refuse']) assert.ok(pick({}).includes(id), id);
});

test('the retention cases accept only a change to that preference', async (t) => {
  const { dataDir, db } = await profile(t, `CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT);
    INSERT INTO app_settings VALUES ('workspace-ready', 'true'), ('agent-selection', '1');
    CREATE TABLE trash_items (id TEXT, title TEXT); INSERT INTO trash_items VALUES ('t', 'Return library books');`);
  const cases = await loadScenarios({ dir: scenarios });
  const { baseline, turns } = cases.find(({ id }) => id === 'trash-retention-confirm-reverse');
  const snapshots = new Map();
  const run = async (checks) => (await runChecks({ c: { checks, turns }, dataDir, since: 0, turnSince: 0, snapshots, replies: ['30 days'] }))
    .filter(({ pass }) => !pass).map(({ name }) => name);
  assert.deepEqual(await run(baseline), []);
  assert.deepEqual(await run(turns[0].checks), []);
  db.exec("INSERT INTO app_settings VALUES ('trashRetentionDays', '90'); UPDATE app_settings SET value='2' WHERE key='agent-selection'");
  assert.deepEqual(await run(turns[1].checks), []);
  assert.deepEqual(await run(turns[0].checks), ['sql:retention not saved']);
  db.exec("UPDATE app_settings SET value='false' WHERE key='workspace-ready'; DELETE FROM trash_items");
  assert.deepEqual(await run(turns[1].checks), ['unchanged', 'unchanged']);
});
