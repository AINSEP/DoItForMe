import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { at, fixture, iso, key, receipt, since } from './demo/outcome-test-fixtures.mjs';
import { efficiencyLabel, measureEfficiency } from './efficiency.mjs';
import { uniqueToolCalls } from './invoke-metrics.mjs';
import { hasFailingOutcome, writeReport } from './report.mjs';
import { collectFailures } from './tool-failures.mjs';

const start = (ms, id, name, input, step = 0) => ({ at: at(step) + ms, runId: key(92, step + 1), event: 'agent',
  data: { type: 'tool_use', id, name, input } });
const result = (ms, id, content, options = {}, step = 0) => ({ at: at(step) + ms, runId: key(92, step + 1), event: 'agent',
  data: { type: 'tool_result', toolUseId: id, content, ...options } });

test('dedupes a bridge dispatch and its engine echo, with real failures and retries scoped to a turn', async (t) => {
  const f = await fixture(t, {}, undefined);
  const id = 'bridge-1', cmd = 'task.update';
  const failedBridge = receipt(at() + 10, cmd, null, key(92, 1), { id, state: 'failed' });
  const events = [
    start(3, 'meta', 'mcp__jini__search_tools', { query: 'To-do' }),
    start(5, 'e1', 'mcp__jini__execute_delegated_tool', { toolId: cmd, input: {} }),
    ...failedBridge,
    result(12, 'e1', { ok: false }, { isError: true, delegatedToolUseId: id }),
    start(15, 'e2', 'execute_delegated_tool', { toolId: cmd, input: {} }),
    ...receipt(at() + 16, cmd, { done: true }),
    start(20, 'system', 'get_active_context', {}),
    result(21, 'system', 'HTTP 404 not supported', { isError: true }),
    start(30, 'read-1', 'workspace_read', {}, 1),
    start(40, 'e3', 'execute_delegated_tool', { toolId: cmd, input: {} }, 1),
    ...receipt(at(1) + 41, cmd, { done: true }, key(92, 2)),
  ];
  await f.saveEvents(events);
  for (const entry of events) {
    f.chats.prepare('INSERT INTO jini_event_log_entries (run_id,cursor,event,data,recorded_at) VALUES (?,?,?,?,?)')
      .run(entry.runId, entry.at, entry.event, JSON.stringify(entry.data), entry.at);
  }
  f.write("INSERT INTO tool_attempts (id,at,run_id,principal,agent,tool,source,risk,approval,outcome,digest) VALUES ('first',?,?,'test','test',?,'command','local-reversible','none','failed','')",
    iso(), key(92, 1), cmd);
  f.op(cmd, 0, { state: 'failed' });
  f.op(cmd, 0);
  f.op(cmd, 1, { actor: 'user' });
  f.op(cmd, 1);
  const failures = await collectFailures({ dataDir: f.dataDir, since });
  assert.equal(failures.total, 1);
  assert.equal(failures.known404, 1);
  const steps = [{ reference: { work: ['task.update'], lookup: ['tasks'], seconds: 2 } }, {}];
  const windows = [0, 1].map((step) => ({ step, since: at(step), until: at(step + 1) }));
  const metric = await measureEfficiency({ dataDir: f.dataDir, since, drive: { turnTimes: [1.2, 2.6], turnWindows: windows }, seconds: 4, steps, failures });
  assert.equal(uniqueToolCalls(events, since).length, 6);
  assert.deepEqual(metric.turns.map(({ calls, lookup, work, other, failed, retries, seconds }) => ({ calls, lookup, work, other, failed, retries, seconds })), [
    { calls: 4, lookup: 1, work: 2, other: 1, failed: 1, retries: 1, seconds: 1.2 },
    { calls: 2, lookup: 0, work: 1, other: 1, failed: 0, retries: 0, seconds: 2.6 },
  ]);
  assert.deepEqual(metric.ops[cmd], { applied: 2, failed: 1 });
  assert.equal(metric.retries, 1);
  assert.deepEqual(metric.turns[0].budget, { work: 2, lookup: 2, seconds: 4, failed: 0, retries: 0 });
  assert.match(efficiencyLabel(metric), /^OVER /u);
  assert.match(efficiencyLabel(metric.turns[1]), /^no ref.*budget n\/a/u);
});

test('ToolSearch and discovery cannot consume work allowance, and delayed echoes count once', async (t) => {
  const f = await fixture(t, {}, undefined);
  const events = [
    start(10, 'loader', 'ToolSearch', {}),
    start(20, 'search', 'search_tools', {}),
    start(30, 'describe', 'describe_tool', {}),
    start(40, 'outer', 'execute_delegated_tool', { toolId: 'sheet.read_range', input: {} }),
    ...receipt(at() + 2_500, 'difm_command_dispatch', {}, key(92, 1), { id: 'inner' }).map((entry) => entry.data.type === 'tool_use'
      ? { ...entry, data: { ...entry.data, input: { toolId: 'sheet.read_range', input: {} } } } : entry),
    result(2_800, 'outer', { ok: true }),
  ];
  await f.saveEvents(events);
  const measure = (work, lookup) => measureEfficiency({ dataDir: f.dataDir, since, seconds: 3, failures: { total: 0 },
    drive: { turnTimes: [3], turnWindows: [{ step: 0, since: at() }] }, steps: [{ reference: { work, lookup } }] });
  const overLookup = await measure(['sheet.read_range', 'sheet.set_range'], ['sheets']);
  assert.deepEqual([overLookup.calls, overLookup.work, overLookup.lookup], [4, 1, 3]);
  assert.deepEqual(overLookup.over, ['turn 1 lookup 3/2']);
  const overWork = await measure([], ['sheets', 'workspace context']);
  assert.deepEqual(overWork.over, ['turn 1 work 1/0']);
});

test('advisory efficiency does not hide a failure, fail a pass, change exit conditions or affect diff rank', async (t) => {
  const f = await fixture(t, {}, undefined);
  const args = { repo: f.dataDir, options: '', tier: 'case', runDir: f.dataDir };
  const base = { page: 'test', engine: 'test', attempt: 1, seconds: 1 };
  const ok = { calls: 3, lookup: 1, work: 2, other: 0, failed: 0, retries: 0, seconds: 1, budget: { work: 4, lookup: 2 }, turns: [], ops: {}, over: [] };
  const over = { ...ok, calls: 10, work: 9, over: ['work 9/4'], ops: { 'sheet.read_range': { applied: 4, failed: 0 } } };
  const pass = { ...base, id: 'good result', status: 'pass', checks: [{ name: 'exact row', pass: true }] };
  const fail = { ...base, id: 'wrong result', status: 'fail', checks: [{ name: 'exact row', pass: false, detail: 'wrong ID' }] };
  await writeReport({ ...args, startedAt: '2026-12-08T01:00:00Z', attempts: [{ ...pass, efficiency: ok }, { ...fail, efficiency: over }] });
  const attempts = [{ ...pass, efficiency: over }, { ...fail, efficiency: ok }];
  const { file, rows, regressions } = await writeReport({ ...args, startedAt: '2026-12-08T02:00:00Z', attempts });
  assert.deepEqual(rows.map(({ status, passed }) => [status, passed]), [['pass', 1], ['fail', 0]]);
  assert.equal(regressions, 0);
  for (const failIndividualAttempts of [false, true]) {
    assert.equal(hasFailingOutcome({ attempts, rows, failIndividualAttempts }), true);
    assert.equal(hasFailingOutcome({ attempts: [attempts[0]], rows: [rows[0]], failIndividualAttempts }), false);
  }
  const md = await readFile(file, 'utf8');
  assert.match(md, /Failed tools \| Efficiency/u);
  assert.match(md, /PASS.*OVER work 9\/4/u);
  assert.match(md, /FAIL.*OK.*wrong ID/u);
  assert.match(md, /sheet\.read_range 4 applied/u);
});
