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
  const steps = [{ reference: { path: ['task.update'], seconds: 2 } }, {}];
  const windows = [0, 1].map((step) => ({ step, since: at(step), until: at(step + 1) }));
  const metric = await measureEfficiency({ dataDir: f.dataDir, since, drive: { turnTimes: [1.2, 2.6], turnWindows: windows }, seconds: 4, steps, failures });
  assert.equal(uniqueToolCalls(events, since).length, 6);
  assert.deepEqual(metric.turns.map(({ calls, meta, delegated, failed, retries, seconds }) => ({ calls, meta, delegated, failed, retries, seconds })), [
    { calls: 4, meta: 1, delegated: 2, failed: 1, retries: 1, seconds: 1.2 },
    { calls: 2, meta: 0, delegated: 1, failed: 0, retries: 0, seconds: 2.6 },
  ]);
  assert.deepEqual(metric.ops[cmd], { applied: 2, failed: 1 });
  assert.equal(metric.retries, 1);
  assert.deepEqual(metric.turns[0].budget, { calls: 4, seconds: 4, failed: 0, retries: 0 });
  assert.match(efficiencyLabel(metric), /^OVER /u);
  assert.match(efficiencyLabel(metric.turns[1]), /^no ref.*budget n\/a/u);
});

test('advisory efficiency does not hide a failure, fail a pass, change exit conditions or affect diff rank', async (t) => {
  const f = await fixture(t, {}, undefined);
  const args = { repo: f.dataDir, options: '', tier: 'case', runDir: f.dataDir };
  const base = { page: 'test', engine: 'test', attempt: 1, seconds: 1 };
  const ok = { calls: 3, meta: 1, delegated: 2, failed: 0, retries: 0, seconds: 1, budget: { calls: 4 }, turns: [], ops: {}, over: [] };
  const over = { ...ok, calls: 9, over: ['calls 9/4'], ops: { 'sheet.read_range': { applied: 4, failed: 0 } } };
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
  assert.match(md, /PASS.*OVER calls 9\/4/u);
  assert.match(md, /FAIL.*OK.*wrong ID/u);
  assert.match(md, /sheet\.read_range 4 applied/u);
});
