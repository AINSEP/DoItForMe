import assert from 'node:assert/strict';
import test from 'node:test';
import type { Caller, CommandRegistry } from '@difm/commands';
import { registerSavedViewCommands } from './views/commands.ts';

type Ports = Parameters<typeof registerSavedViewCommands>[0];
const id = '00000000-0000-4000-8000-000000000003';
const view = { id, revision: 3, saved: true, spec: { title: 'Budget' }, template: { version: '1.0.0' } };

test('view undo and upgrade cards name the view and the version', async () => {
  const commands = new Map<string, Parameters<CommandRegistry<Caller>['register']>[0]>();
  let history = [{ draft: { spec: { title: 'Old budget' } } }];
  registerSavedViewCommands({
    registry: { register: (command: Parameters<CommandRegistry<Caller>['register']>[0]) => { commands.set(command.info.id, command); } } as unknown as CommandRegistry<Caller>,
    store: { current: () => ({ view }), get: () => ({ view, history }) } as unknown as Ports['store'],
    templates: { upgrade: async () => ({ version: '2.0.0', conflicts: [] }) } as unknown as Ports['templates'],
  });
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as Caller;
  const card = (command: string, input: unknown) => commands.get(command)!.prepare(input, caller).approval!();
  const undo = await card('view.undo', { id, revision: 3 });
  assert.equal(undo.detail, 'Budget');
  assert.deepEqual(undo.rows, [{ label: 'Goes back to', value: 'Old budget (the version before revision 3)' }]);
  const upgrade = await card('view.templateUpgrade', { id, revision: 3, apply: true });
  assert.equal(upgrade.detail, 'Budget');
  assert.deepEqual(upgrade.rows, [{ label: 'Version', value: '1.0.0 → 2.0.0' }]);
  history = [];
  await assert.rejects(async () => card('view.undo', { id, revision: 3 }), /There are no edits to undo\./u);
});
