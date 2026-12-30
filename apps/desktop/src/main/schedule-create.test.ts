import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerScheduleCatalog } from '@difm/tasks/tools';

type Schedules = Parameters<typeof registerScheduleCatalog>[0];
type Ports = Parameters<typeof registerScheduleCatalog>[1];
const prompt = {
  name: 'Morning summary', job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Summarize my notes' } },
  enabled: true, catchUp: false, limits: { timeMs: 120_000, tokens: 6144, costMicros: 0 },
};
const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test', timeZone: 'America/Los_Angeles' } as const;

function scheduleCreate() {
  const saved: unknown[] = [];
  const schedules = {
    equivalent: () => undefined,
    create: ({ input }: Parameters<Schedules['create']>[0]) => { saved.push(input); return input; },
    recipes: {},
    proposals: {},
  } as unknown as Schedules;
  const commands = new Map<string, Parameters<Ports['registry']['register']>[0]>();
  registerScheduleCatalog(schedules, {
    registry: { register: (command) => { commands.set(command.info.id, command); } },
    navigate: () => {}, watchTrashPreview: () => assert.fail('Unexpected watch trash preview'),
  });
  const command = commands.get('schedule.create');
  assert.ok(command);
  return { saved, create: async (input: unknown) => (await command.prepare({ input }, caller).apply()).output };
}

test('an untimed prompt job asks when it should run once and saves nothing', async () => {
  const { create, saved } = scheduleCreate();
  for (const timing of [undefined, { kind: 'once' }]) {
    await assert.rejects(create({ ...prompt, timing }), /input\.timing\.at needs epoch milliseconds or an ISO datetime with offset\. What local date and time should this prompt run once\?/u);
  }
  assert.deepEqual(saved, []);
});

test('a prompt with a timestamp and no cadence runs once in the workspace time zone', async () => {
  const { create, saved } = scheduleCreate();
  const at = Date.parse('2030-05-12T09:00:00-07:00');
  await create({ ...prompt, timing: { at } });
  assert.deepEqual(saved, [{ ...prompt, timing: { kind: 'once', at }, timezone: caller.timeZone }]);
});

test('the daily timing for an explicit every morning request stays recurring', async () => {
  const { create, saved } = scheduleCreate();
  const timing = { kind: 'daily', time: '09:00' };
  await create({ ...prompt, timing });
  assert.deepEqual(saved, [{ ...prompt, timing, timezone: caller.timeZone }]);
});

for (const kind of [undefined, 'once'] as const) {
  test(`a one-time prompt accepts an offset datetime with timing.kind ${kind ?? 'omitted'}`, async () => {
    const { create, saved } = scheduleCreate();
    const at = '2030-05-12T09:00:00-07:00';
    await create({ ...prompt, timing: { kind, at } });
    assert.deepEqual(saved, [{ ...prompt, timing: { kind: 'once', at: Date.parse(at) }, timezone: caller.timeZone }]);
  });
}
