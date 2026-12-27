import assert from 'node:assert/strict';
import test from 'node:test';
import type { Caller, Command } from '@difm/commands';
import { registerPluginPageAccess } from './plugin-page-access.ts';

test('the page access card names each permission in words and keeps a code it has no name for', async () => {
  const commands: Command<Caller>[] = [];
  registerPluginPageAccess({ register: (command: Command<Caller>) => { commands.push(command); } } as never,
    { accessTarget: () => ({ title: 'Workspace Simulator', requiresPermissions: ['simulate-delivery', 'future-thing'] }) } as never);
  const card = await commands[0]!.prepare({ contribution: 'workspace-starter/workspace', digest: 'a'.repeat(64), grant: true },
    { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' }).approval!();
  assert.equal(card?.detail, 'Workspace Simulator\nSimulate delivery\nfuture-thing');
});
