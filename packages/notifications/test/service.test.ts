import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NotificationChannel, NotificationEvent, NotificationPreferences, NotificationStore } from '../src/types.js';
import { createNotifications } from '../src/service.js';

type Event = NotificationEvent & { name: 'task-done' | 'chat-reply' };
type Preferences = NotificationPreferences<Event['name']>;

const event: Event = { id: 'e1', name: 'task-done', at: 100, title: 'Done', body: 'A task finished', severity: 'normal' };

function setup({ saved, record = true, explicit }: {
  saved?: Preferences;
  record?: boolean;
  explicit?: (event: Event) => boolean;
} = {}) {
  let at = 5_000;
  let preferences = saved;
  const records: { event: Event; channels: readonly string[]; now: number }[] = [];
  const marks: { channel: string; id?: string; at: number }[] = [];
  const retries: { channel: string; id: string; now: number }[] = [];
  const store: NotificationStore<Event> = {
    outbox: {} as NotificationStore<Event>['outbox'],
    record: ({ event: recorded, channels, now }) => { records.push({ event: recorded, channels, now }); return record; },
    getPreferences: () => preferences,
    putPreferences: ({ preferences: value }) => { preferences = value; },
    list: ({ limit }) => [{ event, readAt: null, status: 'pending', attempts: 0 }].slice(0, limit),
    find: ({ id }) => id === event.id ? event : undefined,
    urgent: ({ limit }) => ({ critical: 1, high: 0, events: [event].slice(0, limit) }),
    unreadCount: ({ channel }) => channel === 'desktop' ? 2 : 0,
    markRead: ({ channel, id, at: markedAt }) => { marks.push({ channel, id, at: markedAt }); return true; },
    eventForDelivery: ({ deliveryId }) => deliveryId === 'd1' ? event : undefined,
    retry: ({ channel, id, now }) => { retries.push({ channel, id, now }); return true; },
  };
  const sent: { deliveryId: string; event: Event }[] = [];
  const desktop: NotificationChannel<Event> = {
    send: async (input) => { sent.push(input); return { kind: 'delivered' } as Awaited<ReturnType<NotificationChannel<Event>['send']>>; },
  };
  const channels = new Map<string, NotificationChannel<Event>>([['desktop', desktop]]);
  const notifications = createNotifications({
    store, channels, explicit, defaults: { triggers: { 'task-done': true, 'chat-reply': true }, quietHours: null },
    clock: { nowMs: () => at }, scheduler: {} as never, random: () => 0.5, logger: {} as never, localMinute: () => 0, eligible: () => true,
  });
  return { notifications, records, marks, retries, sent, preferences: () => preferences, advance: ({ ms }: { ms: number }) => { at += ms; } };
}

test('preferences fall back to defaults and merge saved triggers', () => {
  assert.deepEqual(setup().notifications.preferences(), { triggers: { 'task-done': true, 'chat-reply': true }, quietHours: null });
  const saved = setup({ saved: { triggers: { 'task-done': false }, quietHours: { start: '22:00', end: '07:00' } } as Preferences });
  assert.deepEqual(saved.notifications.preferences(), {
    triggers: { 'task-done': false, 'chat-reply': true }, quietHours: { start: '22:00', end: '07:00' },
  });
});

test('savePreferences stores the full preferences value', () => {
  const { notifications, preferences } = setup();
  const next: Preferences = { triggers: { 'task-done': false, 'chat-reply': true }, quietHours: null };
  notifications.savePreferences({ preferences: next });
  assert.deepEqual(preferences(), next);
});

test('enqueue respects triggers, channel selection and the clock', () => {
  const { notifications, records } = setup();
  assert.equal(notifications.enqueue({ event }), true);
  assert.deepEqual(records.at(-1), { event, channels: ['desktop'], now: 5_000 });
  assert.equal(notifications.enqueue({ event: { ...event, id: 'e2' }, channels: ['missing'] }), false);
  assert.equal(notifications.enqueue({ event: { ...event, id: 'e3' }, channels: ['desktop'] }), true);
  assert.deepEqual(records.at(-1)?.channels, ['desktop']);
});

test('a disabled trigger is skipped unless the caller marks the event explicit', () => {
  const disabled = setup({ saved: { triggers: { 'task-done': false, 'chat-reply': true }, quietHours: null } as Preferences });
  assert.equal(disabled.notifications.enqueue({ event }), false);
  assert.equal(disabled.records.length, 0);
  const explicit = setup({ saved: { triggers: { 'task-done': false, 'chat-reply': true }, quietHours: null } as Preferences,
    explicit: (item) => item.id === 'e1' });
  assert.equal(explicit.notifications.enqueue({ event, channels: ['missing'] }), true);
  assert.deepEqual(explicit.records.at(-1)?.channels, ['missing']);
});

test('a failed record is reported to the caller', () => {
  const { notifications } = setup({ record: false });
  assert.equal(notifications.enqueue({ event }), false);
});

test('inbox reads and delivery actions delegate to the store with the clock time', () => {
  const { notifications, marks, retries, advance } = setup();
  assert.deepEqual(notifications.inbox({ channel: 'desktop', limit: 5 }), {
    entries: [{ event, readAt: null, status: 'pending', attempts: 0 }], unread: 2,
  });
  advance({ ms: 500 });
  assert.equal(notifications.markRead({ channel: 'desktop', id: 'e1' }), true);
  assert.deepEqual(marks, [{ channel: 'desktop', id: 'e1', at: 5_500 }]);
  assert.deepEqual(notifications.find({ channel: 'desktop', id: 'e1' }), event);
  assert.deepEqual(notifications.urgent({ channel: 'desktop', limit: 5 }), { critical: 1, high: 0, events: [event] });
  assert.deepEqual(notifications.eventForDelivery({ channel: 'desktop', deliveryId: 'd1' }), event);
  assert.equal(notifications.retry({ channel: 'desktop', id: 'e1' }), true);
  assert.deepEqual(retries, [{ channel: 'desktop', id: 'e1', now: 5_500 }]);
});

test('drain refuses a channel that is not registered', async () => {
  await assert.rejects(setup().notifications.drain({ channel: 'missing' }), /channel is unavailable/u);
});
