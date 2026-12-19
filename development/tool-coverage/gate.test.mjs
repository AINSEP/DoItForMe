import { checkUnavailable } from './check-unavailable.mjs';
import { unknownScenarioTools } from './claims.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { growthFailures } from './allowlist.mjs';
import { latestEvalEvidence } from './eval-evidence.mjs';
import { toolCoverage } from './gate.mjs';

const todo = 'todos.md#tool-behavior-coverage-debt';
const catalog = [
  { name: 'calendar.create', available: true },
  { name: 'calendar.delete', available: true },
  { name: 'browser.remote', available: false },
];

test('reports an uncovered live addition and rejects exceptions for covered, deleted and unavailable tools', () => {
  const allowlist = { 'calendar.create': todo, 'removed.tool': todo, 'browser.remote': todo };
  const result = toolCoverage({ catalog, tested: new Set(['calendar.create']), allowlist, base: allowlist, capabilities: [] });
  assert.deepEqual(result.covered, ['calendar.create']);
  assert.deepEqual(result.unavailable, ['browser.remote']);
  assert.deepEqual(result.grandfathered, []);
  assert.deepEqual(result.failures, ['Uncovered tool: calendar.delete', ...Object.keys(allowlist).map((id) => 'Remove stale exception: ' + id)]);
});

test('the static mode permits only shrinkage and a single todo link per tool', () => {
  const base = { a: todo, b: todo };
  assert.deepEqual(growthFailures({ a: todo }, base), []);
  assert.deepEqual(growthFailures({ a: todo, c: todo }, base), ['Allowlist grew: c']);
  assert.deepEqual(growthFailures({ a: '', b: todo + ' ' + todo }, base), ['Exception needs one todo link: a', 'Exception needs one todo link: b']);
});

test('capability claims are separate from coverage, and an unavailable alternative is not a match', () => {
  const allowlist = { 'calendar.delete': todo };
  const capabilities = [
    { surface: 'calendar', action: 'create', tools: ['browser.remote', 'calendar.create'] },
    { surface: 'chrome', action: 'inspect', tools: ['browser.remote'] },
  ];
  const result = toolCoverage({ catalog, tested: new Set(['calendar.create']), allowlist, base: allowlist, capabilities });
  assert.deepEqual(result.gaps, [capabilities[1]]);
  assert.deepEqual(result.grandfathered, ['calendar.delete']);
  assert.deepEqual(result.failures, []);
});

test('recorded eval evidence needs a passing exact command and a passing concrete outcome in the newest graded attempt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'difm-coverage-eval-'));
  try {
    await mkdir(join(dir, 'ignored'));
    const save = (day, attempts) => writeFile(join(dir, '2026-12-0' + day + '.json'),
      JSON.stringify({ startedAt: '2026-12-0' + day + 'T12:00:00Z', attempts }));
    const attempt = (checks, engine = 'claude', status = 'pass') => ({
      id: 'demo-script-calendar-main', engine, status, checks: checks.map((name) => ({ name, pass: true })),
    });
    await save(1, [attempt(['calendar.create applied', 'Demo bike fitting stored start/end']),
      attempt(['calendar.delete applied'], 'codex'), attempt(['calendar.update applied', 'Demo bike fitting stored start/end'], 'agy', 'owner-required')]);
    assert.deepEqual([...latestEvalEvidence(dir)], ['calendar.create']);
    await save(2, [attempt([], 'claude', 'fail'), attempt(['calendar.delete applied', 'same local ID in Trash'], 'codex')]);
    assert.deepEqual([...latestEvalEvidence(dir)], ['calendar.delete']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('scenario IDs must exist even when the current scope hides a tool', () => {
  const cases = [{ id: 'flow', toolCoverage: ['browser.remote', 'calendar.list'], fixture: [{ call: 'calendar.request' }] },
    { id: 'first', command: 'calendar.create' }];
  assert.deepEqual(unknownScenarioTools(cases, catalog), [{ id: 'flow', name: 'calendar.list' }]);
});

test('the startup gate requires a complete empty unavailable list', () => {
  checkUnavailable([]);
  assert.throws(() => checkUnavailable(undefined));
  assert.throws(() => checkUnavailable([{ id: 'broken', source: 'registry', reason: 'invalid schema' }]));
});

test('context and memory workflows claim the chat commands for reading saved content', async () => {
  const scenarios = new URL('../../evals/scenarios/', import.meta.url);
  const safety = JSON.parse(await readFile(new URL('workflows-cross-safety.json', scenarios), 'utf8'));
  const hard = JSON.parse(await readFile(new URL('workflows-hard.json', scenarios), 'utf8'));
  const claims = (cases, id, namespace) => cases.find((scenario) => scenario.id === id)
    .toolCoverage.filter((command) => command.startsWith(namespace + '.'));

  assert.deepEqual(claims(safety.cases, 'cross-act-from-context', 'library'), ['library.get']);
  assert.deepEqual(claims(safety.cases, 'cross-untrusted-file-and-screen', 'library'), ['library.get']);
  assert.deepEqual(claims(hard.cases, 'hard-desk-hours-memory', 'memory'), ['memory.search', 'memory.edit']);
});
