import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, type Approval } from '@difm/commands';
import type { SkillLearningStore } from '../../adapters/plugins/skill-learning-store.ts';
import type { CommandCaller } from '../commands.ts';
import { registerSkillCreate } from './skill-create-command.ts';

test('the save-skill card shows all of the instructions being approved', async () => {
  const instructions = `${'1. Open the rehearsal list.\n'.repeat(80)}Then confirm the room is ready.`;
  const approvals: Approval[] = [];
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async (approval) => { approvals.push(approval); return false; } });
  const skills = { head: () => undefined } as unknown as SkillLearningStore;
  registerSkillCreate({ registry, skills, changed: () => {} });
  await assert.rejects(registry.invoke('skill.create',
    { name: 'rehearsal', description: 'Prepare the rehearsal.', instructions },
    { scope: 'test', turn: 'card', actor: 'agent', origin: 'ai-run' }));
  assert.equal(approvals[0]?.preview?.detail, `Prepare the rehearsal.\n\n${instructions}`);
});
