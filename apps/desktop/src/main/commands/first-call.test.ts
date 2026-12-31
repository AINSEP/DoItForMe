import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { packageId, pageTarget, taskIdInput, taskOpenInput } from '@difm/contracts';
import { documentReadCommands } from '@difm/notes-office/tools';
import { buildMemoryTools } from '@difm/chat/tools';
import { registerScheduleCatalog } from '@difm/tasks/tools';
import { z } from 'zod';
import { command, type CommandCaller } from './service.ts';
import { bindCommandSurface } from './mcp.ts';

test('first calls reach dispatch through the published schemas without changing the requested target', async () => {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  for (const [id, input] of Object.entries({ 'task.open': taskOpenInput, 'task.get': taskIdInput,
    'view.get': pageTarget, 'plugin.prepareInstall': packageId })) {
    registry.register(command({ id, input, risk: 'read', description: 'Read the target.', output: z.null(), apply: () => null }));
  }
  const [read] = documentReadCommands<CommandCaller>({ chatRun: () => assert.fail(), read: () => assert.fail(),
    edit: (id, description) => command({ id, description, risk: 'read', input: z.strictObject({}), output: z.null(), apply: () => null }) });
  registry.register(read!);
  for (const tool of buildMemoryTools({ memory: {} as never, changed: () => {} })) registry.register(tool);
  registerScheduleCatalog({ proposals: {}, recipes: {} } as never, { registry, navigate: () => {}, watchTrashPreview: () => assert.fail() });
  const mount = bindCommandSurface({ registry, keywords: () => ({}),
    scopeOf: () => ({ libraryChatId: 'chat', toolProfile: 'full', externalWritesAllowed: true }) });
  const id = randomUUID();
  const at = '2030-05-12T09:00:00-07:00';
  const calls = [
    ['task.open', { taskId: id }, { id }], ['task.get', { taskId: id }, { id }],
    ['doc.read', { documentId: id }, { id }], ['view.get', { viewId: id }, { id }],
    ['plugin.prepareInstall', { pluginId: 'action-items' }, { id: 'action-items' }],
    ['memory.propose', { content: 'I like tea.' }, { text: 'I like tea.' }],
    ['schedule.create', { message: 'Call Sam', at }, { text: 'Call Sam', at }],
  ] as const;
  const rejected: string[] = [];
  for (const [toolId, input, expected] of calls) {
    assert.ok(registry.inputIssues(toolId, input), toolId);
    let committed: unknown;
    const reply = await mount.executeTool({ runId: 'test', commit: async (data) => {
      committed = data.input;
      return { ok: true, output: null };
    } }, { name: 'execute_delegated_tool', input: { toolId, input } });
    if (reply.isError || registry.inputIssues(toolId, committed)) rejected.push(toolId);
    else assert.partialDeepStrictEqual(committed, expected);
  }
  assert.deepEqual(rejected, []);
  const conflict = await mount.executeTool({ runId: 'test', commit: async () => assert.fail('Conflicting targets') },
    { name: 'execute_delegated_tool', input: { toolId: 'task.get', input: { id, taskId: randomUUID() } } });
  assert.equal(conflict.isError, true);
});
