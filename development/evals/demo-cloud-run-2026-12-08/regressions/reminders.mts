import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, type Caller, type Operation } from '../../../../packages/commands/src/index.ts';
import { registerScheduleCatalog } from '../../../../features/tasks/src/tools/schedules.ts';

type Ports = Parameters<typeof registerScheduleCatalog>;
const caller = { actor: 'agent', origin: 'ai-run', scope: randomUUID(), turn: randomUUID(), timeZone: 'America/Los_Angeles' } as const;

function catalog(approve: (proposal: { risk?: string }) => Promise<boolean>) {
  const operations: Operation[] = [];
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: (row) => operations.push({ ...row }), approve });
  const service = {
    equivalent: () => undefined, list: () => [], proposals: { list: () => [] },
    retryDelivery: () => assert.fail('No delivery should run in this registry-only test'),
    create: () => assert.fail('A declined reminder must not be created'),
  } as unknown as Ports[0];
  registerScheduleCatalog(service, {
    registry: registry as unknown as Ports[1]['registry'], navigate: () => {},
    watchTrashPreview: (detail) => ({ title: 'Trash watch', detail, confirmLabel: 'Trash' }),
  });
  return { registry, operations };
}

test('a reminder awaiting approval is audited with its actual destructive risk', async () => {
  let observed: Pick<Operation, 'command' | 'risk' | 'state'>[] = [];
  const { registry, operations } = catalog(async (proposal) => {
    assert.equal(proposal.risk, 'destructive');
    observed = operations.map(({ command, risk, state }) => ({ command, risk, state }));
    return false;
  });
  await assert.rejects(
    registry.invoke('schedule.create', { text: 'Bring the demo adapter', at: '2026-12-09T09:00:00-08:00' }, caller),
    /approval was declined/,
  );
  assert.deepEqual(observed, [{ command: 'schedule.create', risk: 'destructive', state: 'started' }]);
});

test('an assistant can request retry of a specific failed delivery without rerunning the reminder', () => {
  const { registry } = catalog(async () => false);
  const command = registry.describe('schedule.retryDelivery');
  assert.ok(command, 'the exact-delivery command must exist');
  assert.notEqual(command.uiOnly, true, 'the same scoped retry action must be available to chat, with owner approval');
  assert.deepEqual(command.inputSchema.required, ['id']);
  assert.equal(command.risk, 'external');
});
