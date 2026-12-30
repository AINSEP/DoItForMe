import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import type { PageContextSnapshot } from '@difm/contracts';
import { assistantPage, assistantSlugTitle } from './assistant-tasks.ts';

const plain = 'Task from an event link';
// Task ids are UUIDs: a dashboard address with anything else names no task.
const eventId = '00000000-0000-4000-8000-000000000001';
const tasks = {
  forAssistant: <T>(task: T) => task,
  assistantTitle: ({ id, title }: { id: string; title: string }) => id === eventId ? plain : title,
} as unknown as Parameters<typeof assistantPage>[0];

test('the assistant sees the open page without text from an event link', () => {
  const task = { kind: 'task', id: eventId, title: 'Zebra outside' };
  const own = { kind: 'task', id: 'own', title: 'My own task' };
  const note = { kind: 'note', id: eventId, title: 'My note' };
  const href = '#/tasks?task=' + eventId;
  const items = [{ id: eventId, title: 'Zebra outside', kind: 'task', href }];
  const surface = { route: href, visibleEntities: [task, own, note], selection: task };
  // Learned text can quote a page or an email, so it is left out of the page the assistant sees too.
  const learned = [{ id: 'l', title: 'Zebra learned', kind: 'learned-memory', href: '#/learning?item=l' }];
  const page = { ...surface, previousWorkspace: surface, dashboard: {
    approvals: { count: 1, items: learned },
    notifications: { count: 1, items: [{ id: 'n', title: 'A task needs you', detail: 'Zebra outside', kind: 'notification', href }] },
    todos: { overdue: { count: 1, items }, dueToday: { count: 1, items } }, calendar: { count: 1, items }, inbox: { count: 1, items },
  } } as unknown as PageContextSnapshot;
  const seen = assistantPage(tasks)(page);
  ok(!JSON.stringify(seen).includes('Zebra'), JSON.stringify(seen));
  deepStrictEqual(seen.visibleEntities.map(({ title }) => title), [plain, 'My own task', 'My note']);
  equal(seen.selection?.title, plain);
  equal(page.selection?.title, 'Zebra outside', 'the page the person sees is unchanged');
});

test('a page without a selection or dashboard gains no empty fields', () => {
  const page = { route: '#/tasks', visibleEntities: [] } as unknown as PageContextSnapshot;
  deepStrictEqual(assistantPage(tasks)(page), page);
});

test('only an event link title is left out of a readable address', () => {
  const title = assistantSlugTitle(tasks);
  equal(title('task', eventId, 'Zebra outside'), null);
  equal(title('task', 'own', 'My own task'), 'My own task');
  equal(title('note', eventId, 'My note'), 'My note');
  equal(title('task', eventId, null), null);
});
