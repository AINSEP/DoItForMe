import assert from 'node:assert/strict';
import test from 'node:test';
import type { TaskCommand } from './shared.ts';
import { retryCard, scheduleCard } from './schedule-preview.ts';
import { registerWatchCommands } from './watch.ts';

const pairingId = '00000000-0000-4000-8000-000000000001';
const watch = {
  id: '00000000-0000-4000-8000-000000000002', name: 'Release notes',
  job: { kind: 'model-free', handler: 'watch-feed', input: { url: 'https://example.org/feed', everyMinutes: 60 } },
  delivery: { kind: 'channel', id: 'telegram', pairingId },
};
type Card = Parameters<typeof scheduleCard>;
const ports = { deliveryTargets: () => [{ id: 'telegram', pairingId, label: 'Telegram' }] };

test('a schedule card names the schedule, its job and where it delivers', () => {
  const card = scheduleCard(ports, watch as unknown as Card[1], 'Run now');
  assert.equal(card.detail, 'Release notes');
  assert.deepEqual(card.rows, [
    { label: 'Checks for new posts', value: 'https://example.org/feed' },
    { label: 'Delivers to', value: 'Telegram' },
  ]);
});

test('a prompt job card shows its browser access, using the default when unset', () => {
  const access = (browserAccess?: 'full') => scheduleCard(ports, {
    ...watch, job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Check prices', browserAccess } },
  } as unknown as Card[1], 'Run now').rows?.find(({ label }) => label === 'Browser access')?.value;
  assert.equal(access('full'), 'Full access');
  assert.equal(access(), 'Read-only');
  const feed = scheduleCard(ports, watch as unknown as Card[1], 'Run now');
  assert.ok(!feed.rows?.some(({ label }) => label === 'Browser access'));
});

test('a retry card shows the stored message and destination, and refuses when it is gone', () => {
  const card = retryCard({ title: 'Release notes', body: 'Version 2 is out', label: 'Telegram' });
  assert.equal(card.detail, 'Release notes');
  assert.deepEqual(card.rows, [{ label: 'Delivers to', value: 'Telegram' }, { label: 'Message', value: 'Version 2 is out' }]);
  assert.throws(() => retryCard(undefined), /This delivery is no longer available\./u);
});

test('a retry card keeps the end of a long message', () => {
  const body = 'word '.repeat(600) + 'the very last words';
  const card = retryCard({ title: 'Release notes', body, label: 'Telegram' });
  assert.ok(card.rows?.[1]?.value.endsWith('the very last words'));
});

test('a retry card for a stored row without a destination or message says so', () => {
  const card = retryCard({ title: null, body: null, label: null });
  assert.equal(card.detail, 'Scheduled delivery');
  assert.deepEqual(card.rows, [{ label: 'Delivers to', value: 'Destination not recorded' }, { label: 'Message', value: 'Message not recorded' }]);
});

test('watch approval cards name the watch and refuse a removed one', async () => {
  const commands = new Map<string, TaskCommand>();
  type Schedules = Parameters<typeof registerWatchCommands>[1];
  let saved: unknown[] = [watch];
  const schedules = { ...ports, list: () => saved } as unknown as Schedules;
  registerWatchCommands({ register: (command) => { commands.set(command.info.id, command); } },
    schedules, () => assert.fail('unexpected trash preview'));
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;
  const inputs = { 'watch.run_now': { id: watch.id }, 'watch.pause': { id: watch.id, paused: false },
    'watch.update': { id: watch.id, name: 'Releases' } };
  for (const [id, input] of Object.entries(inputs)) {
    const card = await commands.get(id)!.prepare(input, caller).approval!();
    assert.equal(card.detail, 'Release notes', id);
    assert.equal(card.rows?.[1]?.value, 'Telegram', id);
  }
  saved = [];
  await assert.rejects(async () => commands.get('watch.run_now')!.prepare({ id: watch.id }, caller).approval!(), /This watch is unavailable\./u);
});

test('the watch edit card names what changes in words, not field names', async () => {
  const commands = new Map<string, TaskCommand>();
  registerWatchCommands({ register: (command) => { commands.set(command.info.id, command); } },
    { ...ports, list: () => [watch] } as unknown as Parameters<typeof registerWatchCommands>[1], () => assert.fail('unexpected trash preview'));
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' } as const;
  const card = await commands.get('watch.update')!.prepare({ id: watch.id, everyMinutes: 5, severity: 'urgent' }, caller).approval!();
  assert.equal(card.rows?.at(-1)?.value, 'Minutes between checks: 5\nAlert level: urgent');
});

test('a schedule card names an unpaired channel and writes a size in the person\'s language', () => {
  const named = { deliveryTargets: () => [], channelName: (id: string) => id === 'telegram' ? 'Telegram' : undefined, locale: () => 'de' };
  const cleanup = { ...watch, job: { kind: 'model-free', handler: 'chat-retention', input: { thresholdBytes: 2_500_000_000 } } };
  const card = scheduleCard(named, cleanup as unknown as Card[1], 'Run now');
  assert.deepEqual(card.rows, [
    { label: 'Cleans up old chats', value: '2,5\u00a0GB' },
    { label: 'Delivers to', value: 'Telegram (not paired now)' },
  ]);
  const unknown = scheduleCard({ ...named, channelName: () => undefined }, watch as unknown as Card[1], 'Run now');
  assert.equal(unknown.rows?.[1]?.value, 'telegram (not paired now)');
});
