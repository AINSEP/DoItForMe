import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, jsonResult } from '@difm/commands';
import { z } from 'zod';
import { registerActivityHistory } from '@difm/admin/tools';
import { bindCommandSurface } from './mcp.ts';
import { command, type CommandCaller } from './service.ts';

function harness() {
  let value = 'original';
  let approvals = 0;
  let approved = false;
  let visible = true;
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async (_proposal, caller) => {
      approvals++;
      assert.equal(caller.scope, 'chat');
      return approved;
    },
  });
  registerActivityHistory({ registry, list: () => assert.fail('Unexpected renderer history read.'),
    listForChat: async () => ({ rows: [] }), redactTool: (id) => id });
  registry.register(command({
    id: 'sample.batch', description: 'Return a mixed batch.', risk: 'read',
    input: z.strictObject({}), output: z.json(), apply: () => jsonResult({ batch: true, results: [
      { index: 0, ok: true, result: 'found sample' }, { index: 1, ok: false, error: 'missing sample' },
    ] }),
  }));
  const mount = bindCommandSurface({ registry, keywords: () => ({}),
    scopeOf: () => ({ libraryChatId: 'chat', toolProfile: 'full', externalWritesAllowed: true }),
    allowCommand: (id) => id !== 'sample.write' || visible });
  registry.register(command({
    id: 'sample.write', description: 'Update the sample value', risk: 'external',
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
  return { call, registry, approve: () => { approved = true; }, hide: () => { visible = false; },
    value: () => value, approvals: () => approvals };
}

test('the shared command surface validates before dispatch and retains approval, undo and human steps', async () => {
  const { call, approve, hide, value, approvals } = harness();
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
  hide();
  assert.equal((await call(execute, valid)).isError, true);
  assert.equal(value(), 'original');
});

// Before the cutover, these notes explained the legacy behavior exercised above.
// Kept verbatim here as provenance for the exact-text rationale guard.

// search_tools owns discovery now. Historical rationale for the retired local search_commands schema:

// run_command returns the schema inline for repair. describe_tool is the current standalone lookup.
// Historical rationale for the retired recovery hint:

/* A command failed; a command-input error points at describe_command so the next call can be right. */

// Remove after Jini 0.7.10: keep full, model-readable recovery with the failed call.

// Remove after Jini 0.7.10 provides a host-bound run_command with input recovery.
