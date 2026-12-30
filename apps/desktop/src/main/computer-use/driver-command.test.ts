import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, type Approval } from '@difm/commands';
import type { CommandCaller } from '../commands/service.ts';
import { registerDriverCommand } from './driver-command.ts';

const first = { id: 'one', label: 'First driver', implemented: true };
const second = { id: 'two', label: 'Second driver', implemented: false };

function fixture(approve: (card: Approval) => Promise<boolean>) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log() {}, approve });
  const changes: string[] = [];
  const host = { enabled: true, selected: first, ports: { providers: [first, second] }, assertEnabled() {},
    configure(id: string) { changes.push(id); this.selected = second; } };
  registerDriverCommand(registry, host);
  const change = (provider: string) => registry.invoke('computer.set_provider', { provider },
    { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn' });
  return { change, host, changes };
}

test('driver selection validates the current choices and changes without an approval', async () => {
  const { change, changes } = fixture(async () => assert.fail('Unexpected approval'));
  await assert.rejects(change('missing'), /Unknown computer-use provider/u);
  assert.deepEqual(changes, []);
  assert.deepEqual(await change('two'), { provider: 'two' });
  assert.deepEqual(changes, ['two']);
});

test('disabled computer control cannot be changed or prompt for consent', async () => {
  const { change, changes, host } = fixture(async () => { assert.fail('Unexpected approval'); });
  host.enabled = false;
  await assert.rejects(change('two'), /UNAVAILABLE/u);
  assert.deepEqual(changes, []);
});
