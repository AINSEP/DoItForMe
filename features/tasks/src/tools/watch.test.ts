import assert from 'node:assert/strict';
import test from 'node:test';
import { FeedUnavailable } from '../adapters/schedule/feed-source.ts';
import { catalogTaskCopy } from '../core/failure-copy.ts';
import type { TaskCommand } from './shared.ts';
import { registerWatchCommands } from './watch.ts';

test('feed.read reports the original cause once and returns only safe catalog text', async () => {
  const cause = new Error('HTTP 503 from private fixture');
  const reports: unknown[] = [];
  const commands = new Map<string, TaskCommand>();
  type Schedules = Parameters<typeof registerWatchCommands>[1];
  const schedules: Partial<Schedules> = {
    readFeed: async () => { throw new FeedUnavailable(cause); },
    report: (failure: unknown) => reports.push(failure),
  };
  registerWatchCommands({ register: (command) => { commands.set(command.info.id, command); } },
    schedules as Schedules, () => assert.fail('unexpected trash preview'));
  const read = commands.get('feed.read');
  assert.ok(read);
  const plan = read.prepare({ url: 'https://example.org/feed' }, { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' });
  const { output } = await plan.apply();
  assert.deepEqual(output, { status: 'unavailable', message: catalogTaskCopy('feedUnavailable'), items: [] });
  assert.deepEqual(reports, [{ operation: 'feed.read', error: cause }]);
});
