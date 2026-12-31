import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { z } from 'zod';
import { command, type CommandCaller } from '../../commands/service.ts';
import { createDispatcher, priorFailure } from './dispatcher.ts';
import { makeReporter } from './reporter.ts';

function harness(apply: (signal: AbortSignal | undefined) => Promise<string>, extra: { oncePerAgentTurn?: true } = {}) {
  const incidents: string[] = [];
  const run = createDispatcher(makeReporter({ ports: {}, version: 'test', persist: (row) => incidents.push(row.operation) }));
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true, run });
  registry.register(command({ id: 'sample.work', description: 'Do slow sample work.', risk: 'read', ...extra,
    input: z.strictObject({}), output: z.string(), apply: (_input, caller) => apply(caller.signal) }));
  const invoke = (signal?: AbortSignal) => registry.invoke('sample.work', {},
    { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'turn', ...(signal ? { signal } : {}) });
  return { invoke, incidents };
}

/** Resolves when released, or rejects with the abort reason like fetch does. */
function gate() {
  let release!: (value: string) => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const work = (signal: AbortSignal | undefined) => new Promise<string>((resolve, reject) => {
    release = resolve;
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
    entered();
  });
  return { work, started, release: (value: string) => release(value) };
}

function assertCancelled(error: unknown) {
  const failure = priorFailure(error);
  assert.equal(failure?.kind, 'refusal');
  assert.equal(failure?.error.code, 'DIFM_CANCELLED');
  assert.equal(failure?.error.requestId, undefined);
  assert.doesNotMatch(String(error), /could not complete|error [0-9a-f-]{8}/u);
  return true;
}

test('an aborted command leaves no incident and shows no error ID', async () => {
  for (const reason of [undefined, new Error('the person left')]) {
    const pending = gate();
    const { invoke, incidents } = harness(pending.work);
    const controller = new AbortController();
    const result = invoke(controller.signal);
    await pending.started;
    controller.abort(reason);
    await assert.rejects(result, assertCancelled);
    assert.deepEqual(incidents, []);
  }
});

test('a command stopped before its work starts is cancelled, not failed', async () => {
  const { invoke, incidents } = harness(async () => assert.fail('Stopped work must not start.'));
  await assert.rejects(invoke(AbortSignal.abort()), assertCancelled);
  assert.deepEqual(incidents, []);
});

test('an ordinary error while the caller has left is still an incident', async () => {
  const controller = new AbortController();
  const { invoke, incidents } = harness(async () => { controller.abort(); throw new Error('storage broke'); });
  await assert.rejects(invoke(controller.signal), (error: unknown) => priorFailure(error)?.kind === 'incident');
  assert.deepEqual(incidents, ['sample.work']);
});

test('work that finished before the abort still returns its result', async () => {
  const controller = new AbortController();
  const { invoke, incidents } = harness(async () => { controller.abort(); return 'done'; });
  assert.equal(await invoke(controller.signal), 'done');
  assert.deepEqual(incidents, []);
});

test('a timeout the app sets itself is still a failure', async () => {
  const { invoke, incidents } = harness(async () => {
    const timeout = AbortSignal.timeout(1);
    await new Promise((resolve) => timeout.addEventListener('abort', resolve, { once: true }));
    throw timeout.reason;
  });
  await assert.rejects(invoke(new AbortController().signal), (error: unknown) => priorFailure(error)?.kind === 'incident');
  assert.deepEqual(incidents, ['sample.work']);
});

test('a shared once-per-turn command survives one caller leaving', async () => {
  const pending = gate();
  const { invoke, incidents } = harness(pending.work, { oncePerAgentTurn: true });
  const first = new AbortController();
  const results = [invoke(first.signal), invoke(new AbortController().signal)];
  await pending.started;
  first.abort();
  pending.release('shared');
  assert.deepEqual(await Promise.all(results), ['shared', 'shared']);
  assert.deepEqual(incidents, []);
});

test('a shared once-per-turn command stops when every caller has left', async () => {
  const pending = gate();
  const { invoke, incidents } = harness(pending.work, { oncePerAgentTurn: true });
  const callers = [new AbortController(), new AbortController()];
  const results = callers.map((caller) => invoke(caller.signal));
  await pending.started;
  for (const caller of callers) caller.abort();
  for (const result of results) await assert.rejects(result, assertCancelled);
  assert.deepEqual(incidents, []);
});

test('a later caller does not repeat once-per-turn work that had begun before everyone left', { timeout: 5_000 }, async () => {
  const pending = gate();
  let runs = 0;
  const { invoke } = harness((signal) => { runs++; return pending.work(signal); }, { oncePerAgentTurn: true });
  const first = new AbortController();
  const left = invoke(first.signal);
  await pending.started;
  first.abort();
  const late = invoke(new AbortController().signal);
  await assert.rejects(left, assertCancelled);
  await assert.rejects(late, assertCancelled);
  assert.equal(runs, 1);
});

test('dispatcher describes the failed action and keeps operation IDs in diagnostics', async () => {
  const incidents: string[] = [];
  const run = createDispatcher(makeReporter({ ports: {}, version: 'test', persist: (row) => incidents.push(row.operation) }));
  for (const operation of ['messaging.connect', 'sheet.read_range', 'newFeature.someAction', 'invalid id']) {
    await assert.rejects(run(operation, () => { throw new Error('private detail'); }), (error) => {
      const message = priorFailure(error)?.error.message ?? '';
      assert.doesNotMatch(message, /\w\.\w|private detail|invalid id/u);
      assert.match(message, operation === 'messaging.connect' ? /connect.*messaging account/iu : /Do It For Me/u);
      return true;
    });
  }
  assert.deepEqual(incidents, ['messaging.connect', 'sheet.read_range', 'newFeature.someAction', 'commands.legacy']);
});
