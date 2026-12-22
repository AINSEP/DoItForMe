import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, defineCommand } from '@difm/commands';
import { registerChatCommands } from '@difm/chat/tools';
import { bindIntegrationCommands } from '@difm/extensions/tools';
import { notesCatalog } from '@difm/notes-office/tools';
import { registerScheduleCatalog } from '@difm/tasks/tools';
import { registerViewCommands } from '@difm/views-design/tools';
import { registerCalendar, type CalendarCaller } from '../../../../plugins/agent/difm-calendar/src/tools/index.mts';

type Card = { title: string; detail?: string };
type Sink = { register(command: unknown): void };
type Trashed = (...args: unknown[]) => void;
type Case = { id: string; title: string; name: RegExp; input: unknown; bind: (registry: Sink, trashed: Trashed) => void };

const uuid = '00000000-0000-4000-8000-000000000001';
const ports = <T>(value: unknown) => value as T;
const event = { id: 'event-1', title: 'Dentist', start: '2026-12-23T18:00:00.000Z', end: '2026-12-23T19:00:00.000Z',
  all_day: 0, time_zone: 'UTC', location: null, notes: null, updated: 1, deleted: 0 };

const cases: Case[] = [
  { id: 'chat.delete', title: 'Move chat to Trash?', name: /Holiday plans/u, input: { id: 'c1' },
    bind: (registry, trashed) => registerChatCommands(ports({ registry, chat: {}, ready: Promise.resolve({}), trashChat: trashed,
      conversations: { list: () => [{ id: 'c1', title: 'Holiday plans', updatedAt: 1 }] } })) },
  { id: 'schedule.delete', title: 'Move schedule to Trash?', name: /Morning summary/u, input: { id: uuid },
    bind: (registry, trashed) => registerScheduleCatalog(ports({ list: () => [{ id: uuid, name: 'Morning summary' }],
      moveToTrash: trashed, recipes: {}, proposals: {} }), ports({ registry, navigate: () => {} })) },
  { id: 'view.delete', title: 'Move page to Trash?', name: /Budget/u, input: { id: uuid, revision: 1 },
    bind: (registry, trashed) => registerViewCommands(ports({ registry, catalog: {},
      store: { get: () => ({ view: { revision: 1, spec: { title: 'Budget' } } }), trash: trashed } })) },
  { id: 'document.delete', title: 'Move document to Trash?', name: /Lease/u, input: { id: uuid },
    bind: (registry, trashed) => notesCatalog<CalendarCaller>(ports({ importDocument: () => null,
      service: { notes: {}, documents: { get: () => ({ id: uuid, title: 'Lease' }) }, deleteDocument: trashed } }))
      .forEach((entry) => registry.register(entry)) },
  { id: 'calendar.delete', title: 'Move event to Trash?', name: /Dentist, Dec 23, 2026/u, input: { eventId: 'event-1', etag: '1' },
    bind: (registry, trashed) => { registerCalendar(ports({ registry, command: defineCommand<CalendarCaller>(), store: { get: () => event },
      trash: { move: trashed, idFor: () => 'trash-1' }, local: {}, changed: () => {}, show: () => {}, newId: randomUUID })); } },
  { id: 'integration.remove', title: 'Move integration to Trash?', name: /Weather feed/u, input: { id: 'weather' },
    bind: (registry, trashed) => bindIntegrationCommands(ports({ registry, trash: { move: trashed },
      mcp: { list: () => [{ id: 'weather', label: 'Weather feed', pluginManaged: false }], disconnectServer: () => {} } })) },
];

function setup({ bind }: Case) {
  const cards: (Card | undefined)[] = [];
  let trashed = 0;
  const registry = new CommandRegistry<CalendarCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ preview }) => { cards.push(preview); return false; } });
  bind(ports(registry), () => { trashed += 1; });
  return { registry, cards, trashed: () => trashed };
}

for (const entry of cases) {
  test(`${entry.id}: a declined assistant delete names the item and removes nothing`, async () => {
    const { registry, cards, trashed } = setup(entry);
    await assert.rejects(registry.invoke(entry.id, entry.input, { actor: 'agent', origin: 'ai-run', scope: 'other', turn: 'turn' }));
    assert.equal(cards.length, 1);
    assert.equal(cards[0]?.title, entry.title);
    assert.match(cards[0]?.detail ?? '', entry.name);
    assert.match(cards[0]?.detail ?? '', /Trash, where you can restore it/u);
    assert.equal(trashed(), 0);
  });

  test(`${entry.id}: the person's own delete does not ask`, async () => {
    const { registry, cards, trashed } = setup(entry);
    await registry.invoke(entry.id, entry.input, { actor: 'user', origin: 'renderer', scope: 'workspace', turn: 'turn' });
    assert.equal(cards.length, 0);
    assert.equal(trashed(), 1);
  });
}
