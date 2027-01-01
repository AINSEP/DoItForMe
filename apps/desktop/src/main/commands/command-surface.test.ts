import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { revisionBinding, CommandRefusal as RegistryRefusal, CommandRegistry, jsonResult } from '@difm/commands';
import { z } from 'zod';
import { registerActivityHistory } from '@difm/admin/tools';
import { authoredCommandExamples } from './command-examples.ts';
import { commandUsage } from './command-usage.ts';
import { bindCommandSurface, resolveCommandId } from './mcp.ts';
import { createDispatcher, priorFailure } from '../composition/diagnostics/dispatcher.ts';
import { makeReporter } from '../composition/diagnostics/reporter.ts';
import { buildWebTools } from '@difm/extensions/tools';
import { command, type CommandCaller } from './service.ts';

function harness(run?: ReturnType<typeof createDispatcher>, toolProfile: NonNullable<CommandCaller['chatScope']>['toolProfile'] = 'full') {
  let value = 'original';
  let approvals = 0;
  let approved = false;
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {}, run,
    approve: async (_proposal, caller) => {
      approvals++;
      assert.equal(caller.scope, 'chat');
      return approved;
    },
  });
  registerActivityHistory({ now: () => 0, registry, list: () => assert.fail('Unexpected renderer history read.'),
    listForChat: async () => ({ rows: [] }), redactTool: (id) => id });
  registry.register(command({
    id: 'sample.batch', description: 'Return a mixed batch.', risk: 'read',
    input: z.strictObject({}), output: z.json(), apply: () => jsonResult({ batch: true, results: [
      { index: 0, ok: true, result: 'found sample' }, { index: 1, ok: false, error: 'missing sample' },
    ] }),
  }));
  const mount = bindCommandSurface({ registry, keywords: () => ({}),
    scopeOf: () => ({ libraryChatId: 'chat', toolProfile, externalWritesAllowed: true }) });
  registry.register(command({
    id: 'sample.write', description: 'Update the sample value', risk: 'external',
    approvalBinding: revisionBinding('1', 'sample.write', z.strictObject({ target: z.strictObject({ text: z.string() }) }), () => value),
    input: z.strictObject({ target: z.strictObject({ text: z.string() }) }), output: z.string(),
    example: { target: { text: 'replacement' } },
    inverse: () => { const start = value; return () => () => { value = start; }; },
    apply: ({ target }) => (value = target.text),
  }));
  registry.register(command({
    id: 'sample.human', description: 'Ask a human to sign.', risk: 'local-reversible', uiOnly: true,
    humanStep: { reason: 'human-signature', hint: 'Sign in the workspace.', assistedBy: 'sample.write' },
    input: z.strictObject({}), output: z.null(), apply: () => assert.fail('A human step cannot dispatch'),
  }));
  const runId = 'run';
  const call = (name: string, input: unknown) => mount.executeTool({ runId, commit: (data, signal) =>
    mount.bridge.handler({ executionId: randomUUID(), principal: { id: 'desktop-operator', roles: ['owner'] },
      run: { id: runId }, input: data, signal: signal ?? new AbortController().signal }),
  }, { name, input });
  return { call, registry, approve: () => { approved = true; },
    value: () => value, approvals: () => approvals };
}

test('MCP preserves the refusal code in both text and structured results', async () => {
  const run = createDispatcher(makeReporter({ ports: {}, version: 'test', persist: () => assert.fail('Unexpected incident') }));
  const { call, registry } = harness(run);
  registry.register(command({
    id: 'sample.read', description: 'Read a sample.', risk: 'read',
    input: z.strictObject({}), output: z.string(),
    apply: () => { throw new RegistryRefusal('INPUT', 'Choose a sample.'); },
  }));
  const reply = await call('execute_readonly_delegated_tool', { toolId: 'sample.read', input: {} });
  assert.equal(reply.isError, true);
  assert.equal(reply.content, '[DIFM_INPUT] Cannot run operation sample.read. Choose a sample.');
  assert.equal(reply.structuredContent?.['code'], 'DIFM_INPUT');
});

test('authored command examples and optional tools have usable English notes', () => {
  // Optional plugins may be absent from the running conformance fixture.
  for (const id of new Set([...Object.keys(authoredCommandExamples), ...Object.keys(commandUsage)])) {
    const note = commandUsage[id]?.trim();
    assert.ok(note, id);
    assert.doesNotMatch(note, /^Illustrative only/u, id);
  }
});

test('describe_tool publishes the note for a command registered with an inline example', async () => {
  const { call } = harness();
  const reply = await call('describe_tool', { id: 'activity.list' });
  const description = z.object({ usageNotes: z.string() }).parse(JSON.parse(z.string().parse(reply.content)));
  assert.equal(description.usageNotes, commandUsage['activity.list']);
});

test('the shared command surface validates before dispatch and retains approval, undo and human steps', async () => {
  const { call, approve, value, approvals } = harness();
  const execute = 'execute_delegated_tool';
  const toolId = 'sample.write';
  const valid = { toolId, input: { target: { text: 'replacement' } } };
  const invalid = await call(execute, { toolId, input: { target: { text: 9 } } });
  assert.equal(invalid.isError, true);
  assert.match(JSON.stringify(invalid), /invalid_command_arguments/u);
  assert.match(JSON.stringify(invalid), /\/target\/text/u);
  assert.match(JSON.stringify(invalid), /replacement/u);
  assert.equal((await call('execute_readonly_delegated_tool', valid)).isError, true);
  assert.equal(approvals(), 0);
  assert.equal((await call(execute, valid)).isError, true);
  assert.equal(approvals(), 1);
  assert.equal(value(), 'original');
  approve();
  assert.notEqual((await call(execute, valid)).isError, true);
  assert.equal(approvals(), 2);
  assert.equal(value(), 'replacement');
  const human = await call(execute, { toolId: 'sample.human', input: {} });
  assert.equal(human.isError, true);
  assert.match(JSON.stringify(human), /Sign in the workspace.*sample\.write/u);
  const batch = await call('execute_readonly_delegated_tool', { toolId: 'sample.batch', input: {} });
  assert.equal(batch.isError, true);
  assert.match(JSON.stringify(batch), /found sample.*missing sample/u);
  const undo = await call(execute, { toolId: 'undo.apply', input: {} });
  assert.notEqual(undo.isError, true);
  assert.match(JSON.stringify(undo), /sample\.write/u);
  assert.equal(value(), 'original');
  const description = await call('describe_tool', { id: toolId });
  assert.notEqual(description.isError, true);
  assert.match(JSON.stringify(description), /sample\.write/u);
  assert.notEqual((await call(execute, valid)).isError, true);
  assert.equal(approvals(), 3);
  assert.equal(value(), 'replacement');
});

test('describe_tool keeps the catalog instructions alongside the goal approval requirement', async () => {
  const { call, registry } = harness();
  registry.register(command({ id: 'goal.markDone', description: 'Confirm a goal check.', risk: 'local-reversible', agentNeedsPerson: true,
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: 'The fixture only returns a fixed value.' } },
    input: z.strictObject({ goalId: z.uuid(), checkIndex: z.number() }), output: z.null(), apply: () => null }));
  const reply = await call('describe_tool', { id: 'goal.markDone' });
  const description = z.object({ usageNotes: z.string() }).parse(JSON.parse(z.string().parse(reply.content)));
  assert.equal(description.usageNotes, commandUsage['goal.markDone'] + '\nA person must approve this tool call before it can run.');
});

test('the tool catalog adds a person-approval note to a flagged command’s usage notes', async () => {
  const { call, registry } = harness();
  registry.register(command({ id: 'sample.confirm', description: 'Confirm a sample.', risk: 'local-reversible', agentNeedsPerson: true,
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: 'The fixture only returns a fixed value.' } },
    usageNotes: 'Read the sample first.', input: z.strictObject({}), output: z.null(), apply: () => null }));
  const flagged = await call('describe_tool', { id: 'sample.confirm' });
  assert.notEqual(flagged.isError, true);
  assert.ok(typeof flagged.content === 'string');
  // describe_tool appends example guidance after the app's own catalog notes.
  assert.equal(JSON.parse(flagged.content).usageNotes, [
    'Read the sample first.',
    'A person must approve this tool call before it can run.',
    '',
    'Example values illustrate the input shape. Replace placeholders with values from the current app.',
  ].join('\n'));
  const unflagged = await call('describe_tool', { id: 'sample.write' });
  assert.notEqual(unflagged.isError, true);
  assert.doesNotMatch(JSON.stringify(unflagged), /A person must approve/u);
});

// Before the cutover, these notes explained the legacy behavior exercised above.
// Kept verbatim here as provenance for the exact-text rationale guard.

// search_tools owns discovery now. Historical rationale for the retired local search_commands schema:

// run_command returns the schema inline for repair. describe_tool is the current standalone lookup.
// Historical rationale for the retired recovery hint:

/* A command failed; a command-input error points at describe_command so the next call can be right. */

// Remove after Jini 0.7.10: keep full, model-readable recovery with the failed call.

// Remove after Jini 0.7.10 provides a host-bound run_command with input recovery.

test('dispatch preserves the field and reason for refused input without exposing incidents', async () => {
  const incidents: string[] = [];
  const run = createDispatcher(makeReporter({ ports: {}, version: 'test', persist: (error) => incidents.push(error.operation) }));
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true, run });
  registry.register(command({
    id: 'fixture.fill', risk: 'read', description: 'Fill a fixture date.', output: z.string(),
    input: z.strictObject({ values: z.array(z.strictObject({ date: z.string() })) }),
    apply: ({ values }) => {
      const date = values[0]?.date;
      if (!date || date !== '12/09/2026') throw new RegistryRefusal('INPUT', 'values.0.date: enter a valid calendar date.');
      return date;
    },
  }));
  const caller: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' };
  const invoke = (date: unknown) => registry.invoke('fixture.fill', { values: [{ date }] }, caller);
  await assert.rejects(invoke(12), /DIFM_INPUT.*values\.0\.date.*expected string/ui);
  await assert.rejects(invoke('02/30/2026'), /DIFM_INPUT.*values\.0\.date.*valid calendar date/u);
  assert.equal(await invoke('12/09/2026'), '12/09/2026');
  await assert.rejects(run('fixture.fill', async () => { throw new Error('private storage error'); }), (error: unknown) => {
    assert.equal(priorFailure(error)?.kind, 'incident');
    assert.doesNotMatch(String(error), /private storage error/u);
    return true;
  });
  assert.deepEqual(incidents, ['fixture.fill']);
});

test('the workspace catalog discovers and executes web.fetch on the same read-only surface', async () => {
  const { call, registry } = harness();
  const calls: string[] = [];
  for (const tool of buildWebTools({
    read: async ({ url }) => {
      calls.push(url);
      return { url, finalUrl: url, canonicalUrl: url, observedAt: '2026-12-09T18:00:00Z', contentType: 'text/plain', text: 'Example public text' };
    },
    active: () => true, log: () => {},
  })) registry.register(tool);
  const listing = await call('search_tools', { query: 'web.fetch' });
  assert.match(JSON.stringify(listing), /web\.fetch/u);
  const reply = await call('execute_readonly_delegated_tool', { toolId: 'web.fetch', input: { url: 'https://example.com/' } });
  assert.notEqual(reply.isError, true);
  assert.match(JSON.stringify(reply), /Example public text/u);
  assert.deepEqual(calls, ['https://example.com/']);
});

test('a command remains discoverable and executable in a skills-profile run', async () => {
  const { call } = harness(undefined, 'skills');
  assert.equal(Boolean((await call('describe_tool', { id: 'sample.batch' })).isError), false);
  const batch = await call('execute_readonly_delegated_tool', { toolId: 'sample.batch', input: {} });
  assert.match(JSON.stringify(batch), /found sample.*missing sample/u);
});

test('a published plugin tool is discoverable across callers and reaches the active binding', async () => {
  const { registry } = harness();
  const surface = bindCommandSurface({ registry, scopeOf: () => null, keywords: () => ({}) });
  const id = 'plugin_fixture_lookup';
  surface.publishPlugins('publisher', [{
    id, description: 'Look up a fixture record.', readOnly: true,
    purpose: 'Retrieve a sample record.', keywords: 'cobalt ledger',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  }]);
  const calls: unknown[] = [];
  const binding = {
    runId: 'caller',
    commit: async () => assert.fail('Plugin calls do not commit desktop commands.'),
    forward: async (call: unknown) => { calls.push(call); return { record: 'fixture' }; },
  };
  const search = await surface.executeTool(binding, { name: 'search_tools', input: { query: id } });
  assert.match(JSON.stringify(search), new RegExp(id, 'u'));
  const authored = await surface.executeTool(binding, { name: 'search_tools', input: { query: 'cobalt ledger' } });
  assert.match(JSON.stringify(authored), new RegExp(id, 'u'));
  const description = await surface.executeTool(binding, { name: 'describe_tool', input: { id } });
  assert.notEqual(description.isError, true);
  assert.match(JSON.stringify(description), new RegExp(id, 'u'));
  const reply = await surface.executeTool(binding, {
    name: 'execute_readonly_delegated_tool', input: { toolId: id, input: {} },
  });
  assert.notEqual(reply.isError, true);
  assert.deepEqual(JSON.parse(z.string().parse(reply.content)), { record: 'fixture' });
  assert.deepEqual(calls, [{ toolId: id, input: {}, readOnly: true }]);
});

for (const aborted of [false, true]) {
  test(`failed plugin guidance keeps the result and is ${aborted ? 'not reported after an abort' : 'reported'}`, async () => {
    const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
    registry.register(command({ id: 'sample.guided', description: 'Read a guided sample.', risk: 'read', guidanceCapabilities: ['sample'],
      input: z.strictObject({}), output: z.json(), apply: () => ({ sample: 'value' }) }));
    const stop = new AbortController();
    const failure = new Error('guidance failed');
    const reported: unknown[] = [];
    const mount = bindCommandSurface({ registry, keywords: () => ({}), report: (entry) => reported.push(entry),
      scopeOf: () => ({ libraryChatId: 'chat', toolProfile: 'full', externalWritesAllowed: true }),
      guidance: async () => { if (aborted) stop.abort(); throw failure; } });
    const runId = 'run';
    const reply = await mount.executeTool({ runId, commit: (data) => mount.bridge.handler({ executionId: randomUUID(),
      principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: runId }, input: data, signal: stop.signal }),
    }, { name: 'execute_readonly_delegated_tool', input: { toolId: 'sample.guided', input: {} } });
    assert.notEqual(reply.isError, true);
    assert.match(String(reply.content), /value/u);
    assert.deepEqual(reported, aborted ? [] : [{ operation: 'commands.guidance', step: 'commands.guidance', error: failure }]);
  });
}

test('resolves both To-do import spellings alongside the desktop update commands', () => {
  assert.deepEqual(['import_todos', 'import_tasks', 'app_update_state', 'app_install_update'].map(resolveCommandId),
    ['task.importTodos', 'task.importTodos', 'app.updateState', 'app.installUpdate']);
});
