import test from 'node:test';
import assert from 'node:assert/strict';
import { registerGoalCommands } from './goals.ts';
import type { TaskCommandSink } from './shared.ts';

// Same inputs as the authored examples in apps/desktop/src/main/commands/command-examples.ts. A feature test can't import app code.
const id = '00000000-0000-4000-8000-000000000001';
const examples: Record<string, unknown> = {
  'goal.checkKinds': {},
  'goal.get': { goalId: id },
  'goal.list': { state: 'active' },
  'goal.set': { subject: { kind: 'task', taskId: id }, objective: 'Get the invoice done.', checks: [{ kind: 'task.done', taskId: id }], maxAttempts: 3 },
  'goal.check': { goalId: id },
  'goal.resume': { goalId: id, expectedRevision: 1, addAttempts: 1 },
  'goal.cancel': { goalId: id },
  'goal.markDone': { goalId: id, checkIndex: 0 },
  'goal.claimContinuation': { goalId: id, attemptNo: 2 },
};

test('goal commands parse authored inputs and use the intended approval risks', () => {
  const risks = new Map<string, string>();
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;
  const registry: TaskCommandSink = { register: (command) => {
    const { id: commandId } = command.info;
    const request = examples[commandId];
    assert.ok(request, commandId);
    risks.set(commandId, command.prepare(request, caller).risk);
    if (commandId === 'goal.markDone') assert.equal(command.info.agentNeedsPerson, true);
    if (commandId === 'goal.resume') assert.equal(command.prepare({ goalId: id, expectedRevision: 1 }, caller).risk, 'local-reversible');
  } };
  registerGoalCommands({ registry, engine: { checkResume: () => {}, view: () => ({ stopReason: 'exhausted' }) } as never, readCommands: () => [] });
  assert.deepEqual(Object.fromEntries(risks), {
    'goal.checkKinds': 'read', 'goal.get': 'read', 'goal.list': 'read', 'goal.set': 'local-reversible', 'goal.check': 'local-reversible',
    'goal.resume': 'external', 'goal.cancel': 'local-reversible', 'goal.markDone': 'local-reversible', 'goal.claimContinuation': 'local-reversible',
  });
});
