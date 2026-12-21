import { deepStrictEqual, match, ok, rejects, strictEqual } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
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
    deepStrictEqual(await invoke('settings.get'), { aiErrorDetails: true });
    await rejects(invoke('settings.set', { aiErrorDetails: false }), /DIFM_APPROVAL/u);
    deepStrictEqual(await invoke('diagnostics.errors.list'), [summary]);
    approved = true;
    await invoke('settings.set', { aiErrorDetails: false });
    ok(registry.describe('diagnostics.errors.list'));
    deepStrictEqual(await invoke('settings.get'), { aiErrorDetails: false });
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
