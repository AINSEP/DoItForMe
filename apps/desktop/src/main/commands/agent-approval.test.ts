import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CHANGED, CommandRefusal, CommandRegistry, defineCommand, type Caller, type Target } from '@difm/commands';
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

const agent = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'request' } as const;
const person = { actor: 'user', origin: 'renderer', scope: 'test', turn: 'click' } as const;

function approvalHarness(accepted: boolean) {
  const events: string[] = [];
  const registry = new CommandRegistry<Caller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ command: id }) => {
      events.push('approve ' + id);
      return accepted;
    },
  });
  const sample = {
    description: 'Update a sample.', approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless' as const, reason: 'The fixture only records calls.' } }, input: z.strictObject({}), output: z.null(),
    apply: () => { events.push('apply'); return null; },
  };
  registry.register(command({ ...sample, id: 'sample.confirm', risk: 'local-reversible', agentNeedsPerson: true }));
  return { registry, events, sample };
}

test('a flagged local command only applies after agent approval, while a person can act directly', async () => {
  const { registry, events } = approvalHarness(true);
  await registry.invoke('sample.confirm', {}, agent);
  assert.deepEqual(events, ['approve sample.confirm', 'apply']);
  await registry.invoke('sample.confirm', {}, person);
  assert.deepEqual(events, ['approve sample.confirm', 'apply', 'apply']);
});

test('declining a flagged local command blocks agents even on a future transport', async () => {
  // Current Caller variants pair each actor with one origin. Simulate another origin so an origin-only gate fails this test.
  const future = { ...agent, origin: 'future' } as unknown as Caller;
  for (const caller of [agent, future]) {
    const { registry, events } = approvalHarness(false);
    await assert.rejects(registry.invoke('sample.confirm', {}, caller), { status: 'declined' });
    assert.deepEqual(events, ['approve sample.confirm']);
  }
});

test('ordinary local writes stay direct and delegated external approval is decided per call', async () => {
  const { registry, events, sample } = approvalHarness(false);
  registry.register(command({ ...sample, id: 'sample.local', risk: 'local-reversible' }));
  registry.register(command({ ...sample, id: 'sample.external', risk: 'external',
    handlesApproval: (caller) => caller.scope === 'delegated' }));
  await registry.invoke('sample.local', {}, agent);
  await registry.invoke('sample.external', {}, { ...agent, scope: 'delegated' });
  await assert.rejects(registry.invoke('sample.external', {}, agent), { status: 'declined' });
  assert.deepEqual(events, ['apply', 'apply', 'approve sample.external']);
});

test('a command that always handles approval does not prompt twice', async () => {
  const { registry, events, sample } = approvalHarness(false);
  registry.register(command({ ...sample, id: 'sample.delegated', risk: 'external', handlesApproval: true }));
  await registry.invoke('sample.delegated', {}, agent);
  assert.deepEqual(events, ['apply']);
});

test('registration rejects a gated command with no approval binding', () => {
  const registry = new CommandRegistry<Caller>({
    newId: () => 'approval', now: () => 0, log: () => {},
    approve: async () => assert.fail('Registration must not ask for approval.'),
  });
  const spec = {
    id: 'sample.write', description: 'Update the sample.', risk: 'external',
    input: z.strictObject({}), output: z.null(), apply: () => null,
  } as const;
  assert.throws(() => registry.register(command(spec)), /sample\.write.*approval binding/u);
  assert.throws(() => registry.register(command({
    ...spec, approvalBinding: { definitionVersion: '1', freshness: { kind: 'stateless', reason: '  ' } },
  })), /sample\.write.*approval binding/u);
  assert.deepEqual(registry.allInfos(), []);
});

function boundCommand(readRevision: (actor: Caller, inputJson: string) => Promise<readonly Target[]>, apply: (targets?: readonly Target[]) => null = () => null) {
  return command({
    id: 'sample.bound', description: 'Update the reviewed sample.', risk: 'external', oncePerAgentTurn: true,
    approvalBinding: { definitionVersion: '1', freshness: { kind: 'revision', readRevision } },
    input: z.strictObject({ b: z.number(), a: z.number() }), output: z.null(), apply: (_, __, targets) => apply(targets),
  });
}

function registryWithApproval(approve: () => Promise<boolean>) {
  return new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {}, approve });
}

test('readers see canonical input and stable actor and target triples are order independent', async () => {
  const first = { kind: 'sample', id: 'first', version: '1' };
  const second = { kind: 'sample', id: 'second', version: '2' };
  let targets = [first, second, first];
  let operation: string | undefined;
  const registry = registryWithApproval(async () => { targets = [second, first]; return true; });
  registry.register(boundCommand(async ({ actor, operationId }, inputJson) => {
    assert.equal(actor, 'agent');
    assert.equal(inputJson, '{"a":1,"b":2}');
    assert.ok(operationId);
    operation ??= operationId;
    assert.equal(operationId, operation);
    return targets;
  }, (reviewed) => {
    assert.deepEqual(reviewed, [first, second]);
    assert.ok(Object.isFrozen(reviewed));
    assert.ok(reviewed?.every(Object.isFrozen));
    return null;
  }));
  assert.equal(await registry.invoke('sample.bound', { b: 2, a: 1 }, agent), null);
});

test('replacing a target at the same version retires approval and the next invocation asks again', async () => {
  let id = 'first';
  let prompts = 0;
  let writes = 0;
  const registry = registryWithApproval(async () => {
    if (++prompts === 1) id = 'replacement';
    return true;
  });
  registry.register(boundCommand(async () => [{ kind: 'sample', id, version: '1' }], () => { writes++; return null; }));
  await assert.rejects(registry.invoke('sample.bound', { a: 1, b: 2 }, agent), { code: CHANGED });
  assert.equal(writes, 0);
  await registry.invoke('sample.bound', { a: 1, b: 2 }, agent);
  assert.equal(writes, 1);
  assert.equal(prompts, 2);
});

test('a definition change invalidates an accepted approval', async () => {
  const definition = boundCommand(async () => [], () => assert.fail('A stale approval cannot apply.'));
  const registry = registryWithApproval(async () => {
    definition.approvalBinding = { ...definition.approvalBinding!, definitionVersion: '2' };
    return true;
  });
  registry.register(definition);
  await assert.rejects(registry.invoke('sample.bound', { a: 1, b: 2 }, agent), { code: CHANGED });
});

for (const failAfterAcceptance of [false, true]) {
  test(`a revision read error ${failAfterAcceptance ? 'after acceptance' : 'before prompting'} denies execution`, async () => {
    let prompted = false;
    const registry = registryWithApproval(async () => { prompted = true; return true; });
    registry.register(boundCommand(async () => {
      if (prompted === failAfterAcceptance) throw new Error('Reader unavailable');
      return [];
    }, () => assert.fail('A failed revision read cannot apply.')));
    await assert.rejects(registry.invoke('sample.bound', { a: 1, b: 2 }, agent), { code: CHANGED });
    assert.equal(prompted, failAfterAcceptance);
  });
}

test('a command refusal survives the initial snapshot, while the same refusal after approval is CHANGED', async () => {
  const refusal = new CommandRefusal('HUMAN_REQUIRED');
  let blocked = true;
  let prompts = 0;
  const registry = registryWithApproval(async () => {
    prompts++;
    blocked = true;
    return true;
  });
  registry.register(boundCommand(async () => {
    if (blocked) throw refusal;
    return [{ kind: 'sample', id: 'reviewed', version: '1' }];
  }, () => assert.fail('A refused command cannot apply.')));
  const input = { a: 1, b: 2 };

  await assert.rejects(registry.invoke('sample.bound', input, agent), (error) => error === refusal);
  assert.equal(prompts, 0);
  blocked = false;
  await assert.rejects(registry.invoke('sample.bound', input, { ...agent, turn: 'retry' }), { code: CHANGED });
  assert.equal(prompts, 1);
});
