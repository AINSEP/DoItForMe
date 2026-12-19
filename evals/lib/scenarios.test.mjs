import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { loadScenarios, selectRuns } from './scenarios.mjs';

async function rejectsCase(t, values, pattern) {
  const dir = await mkdtemp(path.join(tmpdir(), 'difm-scenario-schema-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const c = { id: 'invalid', page: 'test', turns: [{ say: 'Open Calendar.' }], ...values };
  await writeFile(path.join(dir, 'candidate.json'), JSON.stringify({ cases: [c] }));
  await assert.rejects(loadScenarios({ dir }), pattern);
}

test('rejects a case with no outcome check', async (t) => {
  await rejectsCase(t, { checks: [] }, /candidate\.json invalid: needs at least one outcome check/);
});

test('rejects a first-call case graded only on text or consent', async (t) => {
  await rejectsCase(t, { suite: 'first-call', command: 'calendar.open',
    checks: [{ type: 'reply', matches: '~opened' }, { type: 'approvals' }] }, /persisted or rendered outcome/);
});

test('rejects unscoped interruption', async (t) => {
  await rejectsCase(t, { turns: [{ say: 'Do this', interrupt: true }],
    checks: [{ type: 'url', matches: '~#/calendar' }] }, /interruption needs a prompt and a scoped approval checkpoint/);
});

test('requires a nonblank document title and a prompt for Office references', async (t) => {
  const checks = [{ type: 'task', title: 'Example' }];
  await rejectsCase(t, { checks, turns: [{ say: 'Read it.', referenceDocument: ' ' }] }, /referenceDocument needs/);
  await rejectsCase(t, { checks, turns: [{ referenceDocument: 'Kiln handoff' }] }, /referenceDocument needs/);
});

test('Action Items decision cases share the saved document in both follow-up prompts', async () => {
  const cases = await loadScenarios({ dir: path.resolve(import.meta.dirname, '../scenarios') });
  for (const decision of ['approve', 'dismiss']) {
    const { turns } = cases.find(({ id }) => id === `area-inbox-action-items-${decision}-one`);
    assert.match(turns[0].say, /Create and save a document called Kiln handoff/);
    assert.deepEqual(turns.map(({ referenceDocument }) => referenceDocument), [undefined, 'Kiln handoff', 'Kiln handoff']);
  }
});

test('an unanswered choice can end only the final prompt with its outcome check', async (t) => {
  await rejectsCase(t, { turns: [{ say: 'Clarify this.', endOnChoice: true, checks: [{ type: 'taskCreateOrChoice' }] }, { say: 'Do it.' }],
    checks: [{ type: 'unchanged' }] }, /ending on an unanswered choice requires a final outcome-checked prompt/);
});

test('load and select the new scenarios from the on-disk suite', async () => {
  const cases = await loadScenarios({ dir: path.resolve(import.meta.dirname, '../scenarios') });
  const nav = selectRuns({ cases, suite: 'nav-matrix', engine: 'codex', repeat: 1 });
  const first = selectRuns({ cases, suite: 'first-call', engine: 'codex', repeat: 1 });
  const stress = selectRuns({ cases, stress: true, page: 'stress-more', engine: 'codex', repeat: 1 });
  assert.ok(nav.length > 100);
  for (const { c } of nav) {
    const pair = c.id.replace(/-(dock|main)$/, '');
    assert.ok(nav.some((other) => other.c.id === pair + (c.surface === 'dock' ? '-main' : '-dock')), c.id);
  }
  assert.equal(first.length, 40);
  assert.equal(new Set(first.map(({ c }) => c.command)).size, 40);
  assert.ok(stress.length >= 30);
  assert.ok(stress.filter(({ c }) => c.group === 'long-chat').every(({ c }) => c.turns.length >= 15));
  assert.equal(stress.find(({ c }) => c.id.endsWith('files-500')).c.fixture.flatMap(({ drop }) => drop).length, 500);
  assert.equal(stress.find(({ c }) => c.id.endsWith('todos-200')).c.fixture.length, 200);
  assert.ok(stress.every(({ c }) => c.regression));
  for (const group of new Set(stress.filter(({ c }) => c.group === 'approval').map(({ c }) => c.id.replace(/-(approve|decline|cancel)$/, '')))) {
    for (const decision of ['approve', 'decline', 'cancel']) {
      assert.ok(stress.some(({ c }) => c.id === group + '-' + decision), group + '-' + decision);
    }
  }
  const demo = selectRuns({ cases, suite: 'demo', engine: 'codex', repeat: 1 });
  assert.equal(demo.length, 31);
  assert.equal(demo.find(({ c }) => c.id === 'demo-script-todo-ambiguous').c.turns[0].endOnChoice, true);
});

test('opencode runs the Codex variant of each case with the Codex budget', async () => {
  const cases = await loadScenarios({ dir: path.resolve(import.meta.dirname, '../scenarios') });
  const codex = selectRuns({ cases, suite: 'nav-matrix', engine: 'codex', repeat: 1 });
  const opencode = selectRuns({ cases, suite: 'nav-matrix', engine: 'opencode', repeat: 1 });
  assert.ok(codex.length > 100);
  assert.deepEqual(opencode.map(({ c }) => c.id), codex.map(({ c }) => c.id));
  assert.ok(opencode.every(({ c, engine }) => engine === 'opencode' && c.budget.opencode === c.budget.codex));
  const claudeOnly = [{ id: 'claude-only', suite: 'nav-matrix', engines: ['claude'], budget: { claude: 10, codex: 20 }, tier: 'core' }];
  assert.deepEqual(selectRuns({ cases: claudeOnly, suite: 'nav-matrix', engine: 'opencode', repeat: 1 }), []);
});

test('PDF autofill cases run on both chat surfaces outside the demo suite', async () => {
  const cases = await loadScenarios({ dir: path.resolve(import.meta.dirname, '../scenarios') });
  const jobs = selectRuns({ cases, engine: 'codex', repeat: 1,
    only: ['demo-script-signing-autofill-main', 'demo-script-signing-autofill-dock'] });
  assert.deepEqual(jobs.map(({ c }) => c.surface).sort(), ['dock', 'main']);
  for (const { c } of jobs) {
    assert.equal(c.suite, undefined);
    assert.equal(c.turns.length, 1);
    assert.ok(c.turns[0].beforeApprovalChecks.length);
    assert.ok(c.checks.some(({ type }) => type === 'unchanged'));
  }
});
