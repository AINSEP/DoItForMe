import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { createDemoFixture } from './lib/demo-fixture.mjs';

function offline(t, file, args) {
  const home = mkdtempSync(join(tmpdir(), 'offline-eval-'));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const script = resolve(import.meta.dirname, file);
  const env = { HOME: home, USERPROFILE: home, PATH: process.env.PATH, NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE };
  const result = spawnSync(process.execPath, [script, ...args], { cwd: home, env, encoding: 'utf8', timeout: 45_000 });
  assert.ifError(result.error);
  return result;
}

test('listing a single engine twice selects the same cases twice without starting an evaluation', (t) => {
  const list = (repeat) => offline(t, 'run.mjs', ['--list', '--quick', '--engine', 'codex', '--repeat', repeat]);
  const first = list('1');
  const repeated = list('2');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(repeated.status, 0, repeated.stderr);
  const rows = (result) => result.stdout.trim().split('\n').filter((line) => /\s+codex\s+/u.test(line));
  const cases = rows(first);
  assert.ok(cases.length);
  assert.deepEqual(rows(repeated).sort(), [...cases, ...cases].sort());
});

test('an unknown case reports an empty selection and a failing exit code', (t) => {
  const result = offline(t, 'run.mjs', ['--list', '--case', 'synthetic-unknown-case']);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /0 runs selected/u);
});

for (const [reason, args, message] of [
  ['incompatible profile choices', ['--shared-data', '--fresh-per-case'], /Choose either/u],
  ['conflicting tiers', ['--quick', '--stress'], /Choose one/u],
  ['an unsupported engine', ['--engine', 'fixture'], /--engine must be/u],
  ['a batch below the supported range', ['--batch-size', '14'], /integer from 15 to 30/u],
]) {
  test('the evaluation planner rejects ' + reason + ' before listing any runs', (t) => {
    const result = offline(t, 'run.mjs', ['--list', ...args]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stdout, /runs selected/u);
  });
}

test('fixture reporting distinguishes native checks, a recorded denial and missing evidence', async () => {
  const state = {};
  const checks = [];
  const fixtureCheckpoints = ['native-notification', 'owner:approval-card', 'expected-result'].map((id) => ({ id, instructions: id }));
  const fixture = createDemoFixture({ c: { fixtureCheckpoints }, state });
  await fixture.finish({ drive: { approvals: [{ kind: 'denied' }] }, checks });
  assert.deepEqual(state.fixtureEvidence.map(({ id, status }) => [id, status]), [
    ['native-notification', 'owner-required'], ['owner:approval-card', 'verified'], ['expected-result', 'failed'],
  ]);
  assert.deepEqual(checks.map(({ name, pass }) => [name, pass]), [['fixture:expected-result', false]]);
});

test('an unavailable calendar companion records a failed checkpoint without losing the rest of the report', async () => {
  const state = {};
  const checks = [];
  const fixture = createDemoFixture({
    c: { fixtureRequirements: 'today', fixtureCheckpoints: [{ id: 'calendar-disabled', instructions: 'Check offline mode' }] },
    state, disabledCompanion: async () => { throw new Error('offline'); },
  });
  await fixture.finish({ drive: { approvals: [] }, checks });
  assert.equal(state.fixtureEvidence[0].status, 'failed');
  assert.equal(checks[0].pass, false);
  assert.equal(checks[0].what, 'Check offline mode');
});

test('the demo coverage gate rejects missing assertions, alias duplicates and expired exceptions', (t) => {
  const result = offline(t, '../development/demo-coverage/check.mjs', ['--fixtures']);
  assert.equal(result.status, 0, result.stderr);
  for (const reason of ['assertion disappears', 'alias duplicates', 'expired exception']) {
    assert.ok(result.stdout.includes('FAIL as expected — ' + reason));
  }
});
