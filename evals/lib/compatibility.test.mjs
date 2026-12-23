import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caseCompatibility, verifyTurn } from './compatibility.mjs';
import { inventoryModel, requestedSelection } from './preflight.mjs';
import { gradeChecks } from './outcome.mjs';

const agent = { id: 'test', models: [{ id: 'provider/one' }], requireExplicitModelChoice: true };
const selection = requestedSelection(agent, null, 'provider/one');
const reply = { run_id: 'r', agent_id: 'test', run_status: 'succeeded', content: 'done', created_at: 11 };
const events = [
  { runId: 'r', event: 'start', data: { agentId: 'test' } },
  { runId: 'r', event: 'agent', data: { type: 'status', label: 'model', model: 'provider/one' } },
  { runId: 'r', event: 'end', data: { code: 0, status: 'succeeded' } },
];
const evidence = { events, selection, reply, source: 'eval-host' };

test('completed output needs a nonblank string and a trusted source', () => {
  assert.equal(verifyTurn(evidence).status, 'verified');
  for (const content of [0, false, ' ', {}, [' ', ''], null]) {
    assert.equal(verifyTurn({ ...evidence, reply: { ...reply, content } }).status, 'missing');
  }
  for (const source of [undefined, '', 'chat']) assert.equal(verifyTurn({ ...evidence, source }).status, 'missing');
});

test('launch alone, stale exits and ambiguous models never settle the turn', () => {
  for (const last of [undefined, { ...events[2], runId: 'stale' }, { ...events[2], data: { status: 'succeeded' } }]) {
    assert.equal(verifyTurn({ ...evidence, events: [...events.slice(0, 2), last].filter(Boolean) }).status, 'incomplete');
  }
  assert.equal(verifyTurn({ ...evidence, events: events.slice(1) }).status, 'missing');
  assert.equal(verifyTurn({ ...evidence, events: [events[0], { ...events[1], data: { type: 'status', label: 'model', model: 'other' } }, ...events.slice(1)] }).status, 'incomplete');
});

test('real case grading gates pass and fail on every turn, including engine switches and external drivers', async () => {
  const second = events.map((event) => ({ ...event, runId: 's' }));
  for (const change of [{ family: 'external-driver' }, { requested: 'provider/two' }, { configured: false }]) {
    const drive = { turnWindows: [{ since: 10, selection }, { since: 12, selection: { ...selection, ...change } }] };
    const compatibility = await caseCompatibility({ drive }, async () => [...events, ...second],
      () => [reply, { ...reply, run_id: 's', created_at: 13 }]);
    assert.equal(gradeChecks({ checks: [{ pass: true }], compatibility }).status, 'unverified');
    const failed = gradeChecks({ checks: [{ pass: false }], compatibility });
    assert.equal(failed.status, 'fail');
    assert.equal(failed.compatibilityNote, compatibility.reason);
  }
  const unavailable = await caseCompatibility({ drive: { turnWindows: [] } }, () => { throw new Error('missing'); }, () => []);
  assert.equal(unavailable.status, 'missing');
});

test('only exact configured provider and model IDs are selectable', () => {
  assert.equal(inventoryModel(agent, 'provider/one'), agent.models[0]);
  for (const id of ['provider/other', 'other/one', 'provider/ONE', 'provider/.*', 'one']) {
    assert.equal(inventoryModel(agent, id), undefined);
  }
});

test('external-driver evidence must come from the selected runtime and report its model', async () => {
  const family = 'external-driver';
  const drive = { turnWindows: [{ since: 10, until: 14, selection: { ...selection, family } }] };
  const saved = () => [{ ...reply, agent_id: family }];
  const external = [{ ...events[0], data: { agentId: family } }, ...events.slice(1)];
  const result = (rows) => caseCompatibility({ drive }, async () => rows, saved);
  assert.equal((await result(external)).status, 'verified');
  assert.equal((await result(events)).status, 'incomplete');
  assert.equal((await result([external[0], external[2]])).status, 'requested-only');
  assert.equal((await result([...external, external[2]])).status, 'incomplete');
});

const status = (label, model) => ({ runId: 'r', event: 'agent', data: { type: 'status', label, model } });
const run = (...middle) => [events[0], ...middle, events[2]];

test('the starting_model echo is not a runtime receipt', () => {
  for (const middle of [[], [status('starting_model', 'provider/one')], [status('starting_model', 'other')]]) {
    const check = verifyTurn({ ...evidence, events: run(...middle) });
    assert.equal(check.status, 'requested-only');
    assert.match(check.reason, /no model receipt/u);
    const graded = gradeChecks({ checks: [{ pass: true }], compatibility: check });
    assert.deepEqual([graded.status, graded.compatibilityNote], ['pass', check.reason]);
    assert.equal(gradeChecks({ checks: [{ pass: false }], compatibility: check }).status, 'fail');
  }
});

test('an alias matches its resolved id, with or without a context suffix', () => {
  const alias = { family: 'test', requested: 'sonnet', resolvedId: 'claude-sonnet-x', configured: true };
  const check = (...models) => verifyTurn({ ...evidence, selection: alias,
    events: run(status('starting_model', 'sonnet'), ...models.map((model) => status('initializing', model))) }).status;
  assert.equal(check('claude-sonnet-x[1m]', 'claude-sonnet-x'), 'verified');
  assert.equal(check('claude-opus-x'), 'incomplete');
  assert.equal(check('claude-sonnet-x', 'claude-opus-x'), 'incomplete');
});

test('only a turn the case stops on purpose may end canceled', async () => {
  const stopped = [events[0], events[1], { ...events[2], data: { status: 'canceled', code: null, signal: 'SIGTERM' } }];
  const canceled = { ...reply, run_status: 'canceled', content: '' };
  const result = (expectsCancel) => caseCompatibility({ drive: { turnWindows: [{ since: 10, selection, expectsCancel }] } },
    async () => stopped, () => [canceled]);
  assert.equal((await result(true)).status, 'verified');
  assert.equal((await result(false)).status, 'incomplete');
});
