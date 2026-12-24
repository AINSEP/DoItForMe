import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerTrashCommands } from '@difm/admin/tools';
import type { TrashItem } from '@difm/contracts';
import { nativeText } from './localized-dialog.ts';

type Card = { title: string; detail: string; rows: { label: string; value: string }[] };
type Command = { info: { id: string }; prepare: (input: unknown, caller: unknown) => { approval: () => Card };
  approvalBinding: { freshness: { readRevision: (actor: unknown, input: string) => Promise<unknown> } } };

const first = '00000000-0000-4000-8000-000000000001';
const item = (id: string, fields: Partial<TrashItem> = {}): TrashItem => ({ id, recordId: '11111111-2222-4333-8444-555555555555',
  slug: null, kind: 'Chat', title: 'Holiday plans', deletedAt: Date.parse('2026-12-20T23:30:05Z'),
  deletedBy: { actor: 'user' }, purgeAt: null, daysLeft: null, ...fields });

function card(items: TrashItem[], caller: object = { timeZone: 'Europe/Madrid' }, locale = 'en') {
  const commands: Command[] = [];
  registerTrashCommands({ registry: { register: (command: unknown) => { commands.push(command as Command); } },
    trash: { list: () => items } as never, values: { read: () => locale, set: () => {} } as never,
    changed: () => {}, cleanup: async () => {}, assistantItem: (entry) => entry });
  const empty = commands.find(({ info }) => info.id === 'trash.empty')!;
  return empty.prepare({}, caller).approval();
}
const lines = (items: TrashItem[]) => card(items).rows.map(({ label, value }) => label + ': ' + value);

test('the permanent delete card names each item, its kind and when it left, in the person\'s time zone', () => {
  const shown = card([item(first), item('2', { kind: 'Note', title: 'Groceries', recordId: 'note-9' })]);
  assert.equal(shown.title, 'Delete permanently?');
  assert.equal(shown.detail, '2 items will be permanently deleted. This cannot be undone.');
  assert.deepEqual(shown.rows, [
    { label: 'Chat', value: 'Holiday plans' }, { label: 'Moved to Trash', value: 'Dec 21, 2026, 12:30 AM' },
    { label: 'Note', value: 'Groceries' }, { label: 'Moved to Trash', value: 'Dec 21, 2026, 12:30 AM' },
  ]);
  assert.doesNotMatch(JSON.stringify(shown), /11111111|note-9/);
});

test('items that would look the same are told apart without an id', () => {
  const later = Date.parse('2026-12-20T23:30:40Z');
  assert.deepEqual(lines([item(first), item('2', { deletedAt: later })]).filter((line) => line.startsWith('Moved')),
    ['Moved to Trash: Dec 21, 2026, 12:30:05 AM', 'Moved to Trash: Dec 21, 2026, 12:30:40 AM']);
  assert.deepEqual(lines([item(first), item('2')]).filter((line) => line.startsWith('Chat')),
    ['Chat: Holiday plans (1/2)', 'Chat: Holiday plans (2/2)']);
  const override = (slug: string) => item(slug, { kind: 'Plugin override', title: 'SKILL.md', slug });
  assert.deepEqual(lines([override('weather'), override('calendar')]).filter((line) => line.startsWith('Plugin')),
    ['Plugin override: SKILL.md (weather)', 'Plugin override: SKILL.md (calendar)']);
});

test('the card still binds every field of every item', async () => {
  const commands: Command[] = [];
  const items = [item(first)];
  registerTrashCommands({ registry: { register: (command: unknown) => { commands.push(command as Command); } },
    trash: { list: () => items } as never, values: {} as never, changed: () => {}, cleanup: async () => {}, assistantItem: (entry) => entry });
  const binding = commands.find(({ info }) => info.id === 'trash.empty')!.approvalBinding;
  const revision = async () => JSON.stringify(await binding.freshness.readRevision({}, '{}'));
  const before = await revision();
  items[0] = item(first, { slug: 'changed' });
  assert.notEqual(await revision(), before);
});

test('the card reads kinds in Spanish as the Trash page does', () => {
  const t = nativeText({ read: () => 'es' } as never, () => 'es');
  assert.deepEqual(['Moved to Trash', 'Note', 'To-do', 'Folder', 'Slides', 'Website login'].map((key) => t(key)),
    ['Movido a la papelera', 'Nota', 'Tarea pendiente', 'Carpeta', 'Diapositivas', 'Inicio de sesión web']);
});
