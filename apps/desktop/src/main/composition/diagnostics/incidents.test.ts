import { deepStrictEqual, match, ok, rejects, strictEqual } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CommandApprovalError, CommandRegistry } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { registerSettings } from '../../app-data-ipc.ts';
import { createAppValues } from '../../app-values.ts';
import { priorFailure } from './dispatcher.ts';
import { bindDiagnosticsCommands } from './commands.ts';
import { createDiagnostics, type Diagnostics } from './index.ts';
import { bindProcessIncidents } from './process-incidents.ts';

function profile() {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-incidents-'));
  return { userData, [Symbol.dispose]: () => rmSync(userData, { recursive: true, force: true }) };
}

function bind(diagnostics: Diagnostics) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false, run: diagnostics.dispatch });
  bindDiagnosticsCommands({ registry, diagnostics, values: { read: () => undefined } });
  const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'private-run-id' };
  ok(registry.describe('diagnostics.errors.list'));
  return () => registry.invoke('diagnostics.errors.list', {}, caller);
}

for (const mode of [{ isPackaged: true }, { isPackaged: true, aiTrace: '1' }, { isPackaged: false }, { isPackaged: false, aiTrace: '0' }]) {
  test(`incident tool without SQLite, packaged=${mode.isPackaged}, flag=${mode.aiTrace ?? 'unset'}`, async () => {
    using dir = profile();
    const diagnostics = await createDiagnostics({ userData: dir.userData, version: '0.0.0', isPackaged: mode.isPackaged, env: { DIFM_AI_TRACE: mode.aiTrace } });
    try {
      const list = bind(diagnostics);
      const { errorId } = diagnostics.reporter.record({
        operation: 'files.list', step: 'private prompt', error: new Error('private prompt and tool arguments'),
      }, { attributes: { 'tool.id': 'unregistered-private-id', 'agent.run.id': 'private-run-id', arguments: 'private arguments' } });
      const entry = diagnostics.log.get(errorId);
      ok(entry);
      strictEqual(diagnostics.traceFile, undefined);
      deepStrictEqual(await list(), [{ id: errorId, operation: 'files.list', tool: null, step: 'files.list', cause: 'Unexpected operation failure', time: entry.time }]);
    } finally { await diagnostics.closeTraces(); }
    deepStrictEqual(readdirSync(dir.userData), ['diagnostics-errors.json']);
  });
}

test('dev opt-in returns the stored trace and span only in the tracing session', async () => {
  using dir = profile();
  const options = { userData: dir.userData, version: '0.0.0', env: { DIFM_AI_TRACE: '1' } };
  const diagnostics = await createDiagnostics({ ...options, isPackaged: false });
  const { errorId } = diagnostics.incident({ operation: 'difm.test_error', attributes: { code: 'TEST_ERROR' } });
  const summary = { id: errorId, operation: 'difm.test_error', tool: null, step: 'difm.test_error', cause: 'Diagnostic test', time: diagnostics.log.get(errorId)?.time };
  const result = await bind(diagnostics)().finally(diagnostics.closeTraces);
  ok(diagnostics.traceFile);
  const db = new DatabaseSync(diagnostics.traceFile, { readOnly: true });
  try {
    const ids = db.prepare('SELECT trace_id, span_id FROM errors WHERE error_id = ?').get(errorId);
    ok(ids);
    match(String(ids['trace_id']), /^[a-f0-9]{32}$/u);
    match(String(ids['span_id']), /^[a-f0-9]{16}$/u);
    deepStrictEqual(result, [{ ...summary, ...ids }]);
  } finally { db.close(); }
  const packaged = await createDiagnostics({ ...options, isPackaged: true });
  try {
    strictEqual(packaged.traceFile, undefined);
    deepStrictEqual(await bind(packaged)(), [summary]);
  } finally { await packaged.closeTraces(); }
});

test('AI access defaults on, changes only with approval and covers both incident reads', async () => {
  using dir = profile();
  const diagnostics = await createDiagnostics({ userData: dir.userData, version: '0.0.0', isPackaged: true });
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE app_settings(key TEXT PRIMARY KEY, value TEXT); CREATE TABLE navigation(key TEXT PRIMARY KEY, value TEXT)');
    const values = createAppValues({ db });
    let approved = false;
    let requests = 0;
    const registry = new CommandRegistry<CommandCaller>({
      newId: randomUUID, now: Date.now, log: () => {}, run: diagnostics.dispatch,
      approve: async () => { requests++; return approved; },
    });
    registerSettings({ registry, values, changed: () => {} });
    bindDiagnosticsCommands({ registry, diagnostics, values });
    const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'private-run-id' };
    const invoke = (id: string, input: Record<string, unknown> = {}) => registry.invoke(id, input, caller);
    const { errorId } = diagnostics.reporter.record({
      operation: 'tool.call', step: 'Run tool', error: new TypeError('private prompt and secret arguments'),
    }, { attributes: { 'tool.id': 'settings.get', 'agent.run.id': caller.turn, prompt: 'private prompt' } });
    const entry = diagnostics.log.get(errorId);
    ok(entry);
    const summary = { id: errorId, operation: 'tool.call', tool: 'settings.get', step: 'Run tool', cause: 'TypeError', time: entry.time };
    deepStrictEqual(await invoke('diagnostics.errors.list'), [summary]);
    deepStrictEqual(await invoke('settings.get'), { aiErrorDetails: true, stopOnExit: false, multipleAgents: true });
    await rejects(invoke('settings.set', { aiErrorDetails: false }), /DIFM_APPROVAL/u);
    deepStrictEqual(await invoke('diagnostics.errors.list'), [summary]);
    approved = true;
    await invoke('settings.set', { aiErrorDetails: false });
    ok(registry.describe('diagnostics.errors.list'));
    deepStrictEqual(await invoke('settings.get'), { aiErrorDetails: false, stopOnExit: false, multipleAgents: true });
    const off = (error: unknown) => priorFailure(error)?.error.code === 'DIFM_ERROR_DETAILS_OFF';
    await rejects(invoke('diagnostics.errors.list'), off);
    await rejects(invoke('diagnostics.errors.get', { id: errorId }), off);
    approved = false;
    await rejects(invoke('settings.set', { aiErrorDetails: true }), /DIFM_APPROVAL/u);
    await rejects(invoke('diagnostics.errors.list'), off);
    approved = true;
    await invoke('settings.set', { aiErrorDetails: true });
    strictEqual(requests, 4);
    deepStrictEqual(await invoke('diagnostics.errors.get', { id: errorId }), summary);
    deepStrictEqual(await invoke('diagnostics.errors.list'), [summary]);
  } finally { db.close(); await diagnostics.closeTraces(); }
});

test('each approval failure tells the AI what happened and whether to ask again', async () => {
  using dir = profile();
  const diagnostics = await createDiagnostics({ userData: dir.userData, version: '0.0.0', isPackaged: true });
  try {
    for (const [status, code, message] of [
      ['declined', 'DIFM_APPROVAL', 'The owner declined the proposal, so nothing ran. Do not ask again unless the owner wants it.'],
      ['expired', 'DIFM_APPROVAL_EXPIRED', 'Nobody answered the proposal in time, so nothing ran. Ask again if the change is still wanted.'],
      ['not-approved', 'DIFM_APPROVAL_MISSING', 'The proposal was not approved, so nothing ran. Check with the owner before asking again.'],
    ] as const) {
      await rejects(diagnostics.dispatch('tool.call', () => { throw new CommandApprovalError(status); }), (error) => {
        const failure = priorFailure(error);
        deepStrictEqual([failure?.error.code, failure?.error.message], [code, message]);
        return true;
      });
    }
  } finally { await diagnostics.closeTraces(); }
});

/** One app run over a profile. `quit` is the normal quit; returning without it is a crash or a kill. */
async function run(userData: string, version = '1.2.3') {
  const app = new EventEmitter();
  const diagnostics = await createDiagnostics({ userData, version, isPackaged: true });
  bindProcessIncidents({ app, diagnostics, userData, version });
  return { app, diagnostics, quit: () => { app.emit('will-quit'); } };
}

const markerFile = (userData: string) => path.join(userData, 'diagnostics-run.json');
/** Every stored value of each row, newest first, apart from its random ID and its time. */
const stored = (diagnostics: Diagnostics) => (JSON.parse(JSON.stringify(diagnostics.log.list(10))) as Record<string, unknown>[])
  .map(({ id: _id, time: _time, ...row }) => row);

test('a lost process keeps its reason, exit code and type, in the log and for the AI', async () => {
  using dir = profile();
  const { app, diagnostics, quit } = await run(dir.userData);
  app.emit('render-process-gone', {}, {}, { reason: 'crashed', exitCode: 133 });
  app.emit('child-process-gone', {}, { type: 'Sandbox helper', reason: 'oom', exitCode: -1073741819, name: 'private name' });
  const listed = await bind(diagnostics)() as Record<string, unknown>[];
  deepStrictEqual(listed.map(({ operation, reason, exitCode, processType }) => ({ operation, reason, exitCode, processType })), [
    { operation: 'process.child_gone', reason: 'oom', exitCode: -1073741819, processType: 'sandbox-helper' },
    { operation: 'process.renderer_gone', reason: 'crashed', exitCode: 133, processType: undefined },
  ]);
  const stored = readFileSync(path.join(dir.userData, 'diagnostics-errors.json'), 'utf8');
  ok(!stored.includes('private name'));
  // A restart reads the same rows back.
  quit();
  const next = await run(dir.userData);
  deepStrictEqual(await bind(next.diagnostics)(), listed);
  next.quit();
});

test('a clean exit is not an incident', async () => {
  using dir = profile();
  const { app, diagnostics, quit } = await run(dir.userData);
  app.emit('render-process-gone', {}, {}, { reason: 'clean-exit', exitCode: 0 });
  app.emit('child-process-gone', {}, { type: 'Utility', reason: 'clean-exit', exitCode: 0 });
  deepStrictEqual(diagnostics.log.list(10), []);
  quit();
});

test('unknown process details are mapped to a fixed value or dropped, never stored as text', async () => {
  using dir = profile();
  const { app, diagnostics, quit } = await run(dir.userData);
  app.emit('child-process-gone', {}, { type: 'private type', reason: 'private reason', exitCode: 1.5 });
  const [row] = diagnostics.log.list(10);
  ok(row);
  strictEqual(row.reason, 'unknown');
  strictEqual(row.processType, 'unknown');
  strictEqual(row.exitCode, undefined);
  ok(!readFileSync(path.join(dir.userData, 'diagnostics-errors.json'), 'utf8').includes('private'));
  quit();
});

test('a run that ended without a normal quit is recorded once, with its start and version', async () => {
  using dir = profile();
  await run(dir.userData, '1.2.3');
  const { startedAt } = JSON.parse(readFileSync(markerFile(dir.userData), 'utf8')) as { startedAt: string };
  const second = await run(dir.userData, '1.2.4');
  const rows = second.diagnostics.log.list(10);
  deepStrictEqual(rows.map(({ operation, runStartedAt, runVersion }) => ({ operation, runStartedAt, runVersion })),
    [{ operation: 'process.unclean_exit', runStartedAt: startedAt, runVersion: '1.2.3' }]);
  second.quit();
  const third = await run(dir.userData);
  // Rows read back from disk drop the keys that were only ever undefined in memory; every stored value must match.
  deepStrictEqual(third.diagnostics.log.list(10), JSON.parse(JSON.stringify(rows)));
  third.quit();
});

test('a normal quit leaves no marker and records nothing', async () => {
  using dir = profile();
  (await run(dir.userData)).quit();
  ok(!existsSync(markerFile(dir.userData)));
  const next = await run(dir.userData);
  deepStrictEqual(next.diagnostics.log.list(10), []);
  next.quit();
});

test('a damaged marker still records the unclean exit, without its text', async () => {
  using dir = profile();
  writeFileSync(markerFile(dir.userData), 'private text');
  const { diagnostics, quit } = await run(dir.userData);
  deepStrictEqual(stored(diagnostics), [
    { operation: 'process.unclean_exit', code: 'INCIDENT' },
    { operation: 'process.run_marker.read', code: 'INCIDENT', cause: 'SyntaxError' },
  ]);
  ok(!readFileSync(path.join(dir.userData, 'diagnostics-errors.json'), 'utf8').includes('private'));
  quit();
});

test('a marker that cannot be written or removed does not stop a start or a quit', async () => {
  using dir = profile();
  mkdirSync(markerFile(dir.userData));
  const { diagnostics, quit } = await run(dir.userData);
  quit();
  deepStrictEqual(stored(diagnostics), ['remove', 'write', 'read'].map((step) => (
    { operation: 'process.run_marker.' + step, code: 'INCIDENT' })));
});

test('a failure that cannot be recorded either does not stop a start or a quit', () => {
  using dir = profile();
  mkdirSync(markerFile(dir.userData));
  const app = new EventEmitter();
  const fail = () => { throw new Error('the disk is full'); };
  bindProcessIncidents({ app, diagnostics: { incident: fail, record: fail }, userData: dir.userData, version: '1.2.3' });
  app.emit('will-quit');
});

test('a row stored before the process fields still reads', async () => {
  using dir = profile();
  const old = { id: 'ERR-0000-0000-0000-0001', operation: 'process.child_gone', time: '2026-01-01T00:00:00.000Z', code: 'INCIDENT' };
  writeFileSync(path.join(dir.userData, 'diagnostics-errors.json'), JSON.stringify([old]));
  const diagnostics = await createDiagnostics({ userData: dir.userData, version: '0.0.0', isPackaged: true });
  deepStrictEqual(diagnostics.log.list(10), [old]);
});
