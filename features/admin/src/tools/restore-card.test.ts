import assert from 'node:assert/strict';
import test from 'node:test';
import type { Command } from '@difm/commands';
import type { AdminCaller } from '../core/index.ts';
import { registerBackupCommands } from './backups.ts';

const id = 'difm-20261220T233000000Z-00000000.difmbackup';

test('the restore card writes the backup time in the person\'s language and time zone', async () => {
  const commands = new Map<string, Command<AdminCaller>>();
  registerBackupCommands<AdminCaller>({ registry: { register: (command) => { commands.set(command.info.id, command); } },
    backups: { list: async () => ({ backups: [{ id, createdAt: '2026-12-20T23:30:00.000Z', bytes: 1, encrypted: false }] }) } as never,
    saveFile: async () => undefined, pickFile: async () => undefined, locale: () => 'es' });
  const card = await commands.get('workspace.backup.restoreLocal')!.prepare({ id },
    { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test', timeZone: 'Europe/Madrid' }).approval!();
  assert.match(card?.detail ?? '', /made 21 dic 2026, 0:30\. /u);
});
