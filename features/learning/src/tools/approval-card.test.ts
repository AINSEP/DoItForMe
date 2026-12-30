import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, type Approval } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import type { LearningService } from '../adapters/service.js';
import { buildLearningCommands } from './index.js';

test('the remember card shows the whole text being approved', async () => {
  const afterText = `${'Keep replies short. '.repeat(30)}Then send the report.`;
  const service = { get: () => ({ id: 'entry', kind: 'memory', action: 'added', afterText }) } as unknown as LearningService;
  const approvals: Approval[] = [];
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async (approval) => { approvals.push(approval); return false; } });
  for (const command of buildLearningCommands({ service, reviewModel: () => null })) registry.register(command);
  await assert.rejects(registry.invoke('learning.decide', { id: 'entry', accept: true },
    { scope: 'test', turn: 'card', actor: 'agent', origin: 'ai-run' }));
  assert.equal(approvals[0]?.preview?.detail, `Remember: ${afterText}`);
});
