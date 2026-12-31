import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { registerScheduleProposalReview } from './schedule-proposal-review.ts';
import type { TaskCommandCaller } from './shared.ts';

test('one proposal review shows plain prompt settings before saving once', async () => {
  const id = crypto.randomUUID();
  const input = { name: 'Morning summary', timing: { kind: 'daily', time: '09:00' }, timezone: 'UTC',
    enabled: true, catchUp: false, limits: { tokens: 1500, timeMs: 30000, costMicros: 0 },
    job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Read the news', model: 'fixture', skill: 'news',
      watch: { url: 'https://example.org/feed', format: 'feed' } } } };
  const events: string[] = [];
  const registry = new CommandRegistry<TaskCommandCaller>({ newId: () => crypto.randomUUID(), now: Date.now, log: () => {},
    approve: async ({ preview }) => {
      events.push('review');
      const rows = Object.fromEntries(preview!.rows!.map(({ label, value }) => [label, value]));
      assert.equal(rows['Model'], 'fixture');
      assert.equal(rows['Model token budget'], '1500');
      assert.equal(rows['Watch address'], input.job.input.watch.url);
      assert.equal(rows['Prompt'], input.job.input.prompt);
      assert.ok(!Object.values(rows).some((value) => String(value).startsWith('{')));
      return true;
    } });
  registerScheduleProposalReview(registry, { equivalent: () => undefined, proposals: {
    list: () => [{ id, input }], confirm: () => { events.push('save'); return { id }; },
  } } as unknown as Parameters<typeof registerScheduleProposalReview>[1]);
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run',
    chatScope: { approveInChat: async () => assert.fail('Unexpected extra approval') },
    tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } } } as TaskCommandCaller;
  await registry.invoke('schedule.reviewProposal', { id, action: 'apply' }, caller);
  assert.deepEqual(events, ['review', 'save']);
});
