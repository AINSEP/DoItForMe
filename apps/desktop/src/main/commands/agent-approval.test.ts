import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, defineCommand, type Caller } from '@difm/commands';
import { z } from 'zod';

const command = defineCommand<Caller>();

test('the registry rejects delegated approval on commands that require an agent to ask a person', () => {
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async () => assert.fail('Registration should never request approval.') });
  const fixture = {
    description: 'Update a sample.', risk: 'local-reversible', agentNeedsPerson: true,
    input: z.strictObject({}), output: z.null(), apply: () => null,
  } as const;
  assert.throws(() => registry.register(command({ ...fixture, id: 'sample.static', handlesApproval: true })),
    /sample\.static cannot combine agentNeedsPerson with handlesApproval/u);
  assert.throws(() => registry.register(command({ ...fixture, id: 'sample.conditional',
    handlesApproval: () => assert.fail('Registration should never evaluate delegation.') })),
  /sample\.conditional cannot combine agentNeedsPerson with handlesApproval/u);
  assert.deepEqual(registry.allInfos(), []);
});
