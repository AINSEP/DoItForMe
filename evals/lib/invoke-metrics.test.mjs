import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreInvokes, summaryLines, uniqueToolCalls } from './invoke-metrics.mjs';

const event = (at, data, runId = 'run') => ({ at, data, runId, event: 'agent' });
const start = (at, id, command, options) => event(at, {
  type: 'tool_use', name: 'mcp__jini__invoke', id, input: { command, input: {} }, ...options,
});
const result = (at, toolUseId, content, options) => event(at, { type: 'tool_result', toolUseId, content, ...options });

test('excludes discovery, deduplicates paired events, counts only invalid invokes before arrival', () => {
  const events = [
    start(10, 'search', 'navigation.open', { name: 'search_commands' }),
    start(11, 'first', 'navigation.open'),
    start(12, 'bridge', 'navigation.open', { name: 'invoke', toolOrigin: 'bridge' }),
    result(13, 'bridge', { ok: false, code: 'unknown_item' }),
    result(14, 'first', 'HTTP 400: bad shape', { isError: true, delegatedToolUseId: 'bridge' }),
    start(15, 'second', 'doc.open'),
    result(19, 'second', { ok: true }),
    start(21, 'late', 'navigation.open'),
    result(22, 'late', 'HTTP 400: bad shape', { isError: true }),
  ];
  assert.deepEqual(scoreInvokes({ events, since: 10, successAt: 20, command: 'navigation.open' }),
    { firstInvoke: 'navigation.open', firstValid: false, targetFirstValid: false, invalid: 1 });
  assert.equal(scoreInvokes({ events, since: 10 }).invalid, 2);
});

test('does not call an approval denial invalid or a missing result valid', () => {
  const events = [start(10, 'first', 'task.delete'), result(12, 'first', 'HTTP 400: DIFM_APPROVAL', { isError: true })];
  assert.deepEqual(scoreInvokes({ events, since: 9, command: 'task.delete' }),
    { firstInvoke: 'task.delete', firstValid: true, targetFirstValid: true, invalid: 0 });
  assert.equal(scoreInvokes({ events: events.slice(0, 1), since: 9, command: 'task.delete' }).firstValid, null);
});

test('reports the actual first command separately from the intended probe and marks missing evidence', () => {
  const events = [start(10, 'first', 'task.list'), result(12, 'first', '[]')];
  const invokeMetrics = scoreInvokes({ events, since: 9, command: 'task.update' });
  assert.deepEqual(invokeMetrics, { firstInvoke: 'task.list', firstValid: true, targetFirstValid: null, invalid: 0 });
  const lines = summaryLines([
    { engine: 'claude', command: 'task.update', status: 'pass', invokeMetrics },
    { engine: 'claude', command: 'task.update', status: 'error' },
    { engine: 'claude', command: 'task.update', status: 'skipped' },
  ]);
  assert.ok(lines.includes('claude | 1/2 (50%) | 1/1 (100%) | 1'));
  assert.ok(lines.includes('task.update | claude | task.list, — | 1/1 (100%) | 0/2 (0%) | 1/2 (50%)'));
});

test('counts canonical discovery and execution errors and identifies the first delegated command', () => {
  const events = [
    start(10, 'search', '', { name: 'search_tools', input: {} }),
    result(11, 'search', 'invalid_argument', { isError: true }),
    start(12, 'describe', '', { name: 'describe_tool', input: { id: 'task.list' } }),
    result(13, 'describe', 'unknown_tool', { isError: true }),
    start(14, 'execute', '', { name: 'execute_delegated_tool', input: { toolId: 'task.list', input: {} } }),
    result(15, 'execute', { code: 'invalid_command_arguments' }, { isError: true }),
  ];
  assert.deepEqual(scoreInvokes({ events, since: 9, command: 'task.list' }),
    { firstInvoke: 'task.list', firstValid: false, targetFirstValid: false, invalid: 3 });
});

test('the advisory projection does not merge a completed rejection with a later successful dispatch', () => {
  const events = [
    start(10, 'rejected', 'task.list'),
    result(11, 'rejected', 'validation error', { isError: true }),
    start(12, 'retried', 'task.list'),
    start(13, 'inner', null, { name: 'difm_command_dispatch', toolOrigin: 'bridge', input: { toolId: 'task.list', input: {} } }),
    result(14, 'inner', { ok: true }),
    result(15, 'retried', { ok: true }),
  ];
  assert.deepEqual(uniqueToolCalls(events, 0).map(({ failed, delegated }) => [failed, delegated]), [[true, true], [false, true]]);
  assert.deepEqual(scoreInvokes({ events, since: 0, command: 'task.list' }),
    { firstInvoke: 'task.list', firstValid: false, targetFirstValid: false, invalid: 1 });
});

test('a slow bridge echo inside the engine call is one work call, but an independent dispatch is not', () => {
  const bridge = (at, id) => start(at, id, null, { name: 'difm_command_dispatch', toolOrigin: 'bridge', input: { toolId: 'task.list', input: {} } });
  const events = [start(10, 'outer', 'task.list'), bridge(2_010, 'echo'), result(2_012, 'echo', { ok: true }),
    result(2_015, 'outer', { ok: true }), bridge(2_020, 'new')];
  assert.deepEqual(uniqueToolCalls(events, 0).map(({ at, delegated }) => [at, delegated]), [[2_010, true], [2_020, false]]);
});
