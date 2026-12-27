import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createSavedCharts } from '@difm/admin/adapters';
import { registerActivityHistory, registerSavedChartCommands } from '@difm/admin/tools';
import { CommandRegistry, defineCommand } from '@difm/commands';
import { registerChatCommands, registerMemoryActions } from '@difm/chat/tools';
import { bindIntegrationCommands, bindPackageCommands } from '@difm/extensions/tools';
import { bindOfficeCatalog } from '@difm/notes-office/adapters';
import { notesCatalog, officeCatalog } from '@difm/notes-office/tools';
import { registerScheduleCatalog } from '@difm/tasks/tools';
import { buildViewTools, registerViewCommands } from '@difm/views-design/tools';
import { registerCalendar, type CalendarCaller } from '../../../../plugins/agent/difm-calendar/src/tools/index.mts';

type Card = { title: string; detail?: string };
type Sink = { register(command: unknown): void };
type Trashed = (...args: unknown[]) => void;
type Case = { id: string; title: string; name: RegExp; input: unknown; bind: (registry: Sink, trashed: Trashed) => void;
  restore?: RegExp; caller?: object };

const uuid = '00000000-0000-4000-8000-000000000001';
const ports = <T>(value: unknown) => value as T;
const event = { id: 'event-1', title: 'Dentist', start: '2026-12-23T18:00:00.000Z', end: '2026-12-23T19:00:00.000Z',
  allDay: false, timeZone: 'UTC', etag: '1' };
const signal = new AbortController().signal;
const tool = { context: { principal: { id: 'desktop-operator' }, signal, run: { id: 'run' } } };
const lease = { id: uuid, kind: 'Document', title: 'Lease draft', revision: 1, trashed: false };

function office(registry: Sink, trashed: Trashed, id: string) {
  officeCatalog<CalendarCaller>(ports({ chatRun: () => ({ runId: 'run', signal }), chatForRun: () => 'chat', editorScope: () => undefined,
    undo: () => ({ info: { id: 'undo' } }), editors: { officeItem: () => lease,
      officeRequest: async ({ type }: { type: string }) => { if (type === 'trash') trashed(); return lease; } } }))
    .filter((entry) => entry.info.id === id).forEach((entry) => registry.register(entry));
}

function views(registry: Sink, id: string, extra: object) {
  buildViewTools(ports({ newId: () => 'surface', chatForRun: () => 'chat', activeViewForRun: () => undefined, catalog: {}, templates: {}, ...extra }))
    .filter((entry) => entry.info.id === id).forEach((entry) => registry.register(entry));
}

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
      trash: { move: trashed, idFor: () => 'trash-1' }, local: {}, carried: { refused: [], olderVersionChanged: false }, changed: () => {}, show: () => {}, newId: randomUUID })); } },
  { id: 'integration.remove', title: 'Move integration to Trash?', name: /Weather feed/u, input: { id: 'weather' },
    bind: (registry, trashed) => bindIntegrationCommands(ports({ registry, trash: { move: trashed },
      mcp: { list: () => [{ id: 'weather', label: 'Weather feed', pluginManaged: false }], disconnectServer: () => {} } })) },
  { id: 'plugin.saveNotes', title: 'Move plugin notes to Trash?', name: /Notes of Weather watcher/u, input: { id: 'weather', content: '' },
    bind: (registry, trashed) => bindPackageCommands(ports({ registry, mcp: {}, changed: () => {}, setup: {}, packages: {
      enabled: () => true, notes: () => 'Check the pier forecast', saveNotes: trashed,
      get: () => ({ name: 'Weather watcher', root: 'r', digest: 'd', version: '1', enabled: true }) } })) },
  { id: 'doc.trash', title: 'Move document to Trash?', name: /Lease draft/u, input: { officeId: uuid, revision: 1, trashed: true },
    bind: (registry, trashed) => office(registry, trashed, 'doc.trash') },
  { id: 'page.manage', title: 'Move page to Trash?', name: /Budget/u, input: { action: 'trash', id: uuid, revision: 1, trashed: true },
    caller: { tool }, bind: (registry, trashed) => {
      const view = { id: uuid, revision: 1, saved: true, trashed: false, spec: { title: 'Budget' } };
      views(registry, 'page.manage', { store: { get: () => ({ view }), trash: () => { trashed(); return view; } } });
    } },
  { id: 'collection.write', title: 'Delete row?', name: /Courier/u, restore: /restore it from the deleted rows/u, caller: { tool },
    input: { collection: uuid, mutation: { operation: 'delete', row: uuid, rowRevision: 1 } },
    bind: (registry, trashed) => views(registry, 'collection.write', { records: {
      row: () => ({ values: { name: 'Courier' }, revision: 1, undoRemoves: false }),
      get: () => ({ title: 'Requests', fields: [{ id: 'name', title: 'Name' }] }), write: () => { trashed(); return {}; } } }) },
  { id: 'memory.delete', title: 'Move memory to Trash?', name: /oat milk/u, input: { action: 'delete', id: uuid },
    bind: (registry, trashed) => registerMemoryActions(ports({ registry, changed: () => {}, moveToTrash: trashed, memory: {
      list: () => ({ entries: [{ id: uuid, text: 'Prefers oat milk', kind: 'preference', state: 'accepted' }], nextOffset: null }) } })) },
  { id: 'visualization.change', title: 'Move chart to Trash?', name: /Sales by month/u, input: { action: 'trash', id: uuid },
    bind: (registry, trashed) => registerSavedChartCommands<CalendarCaller>(ports(registry), ports({ title: () => 'Sales by month',
      revision: () => '1', change: () => { trashed(); return { id: uuid }; } })) },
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
    await assert.rejects(registry.invoke(entry.id, entry.input, { ...entry.caller, actor: 'agent', origin: 'ai-run', scope: 'other', turn: 'turn' }));
    assert.equal(cards.length, 1);
    assert.equal(cards[0]?.title, entry.title);
    assert.match(cards[0]?.detail ?? '', entry.name);
    assert.match(cards[0]?.detail ?? '', entry.restore ?? /Trash, where you can restore it/u);
    assert.equal(trashed(), 0);
  });

  test(`${entry.id}: the person's own delete does not ask`, async () => {
    const { registry, cards, trashed } = setup(entry);
    await registry.invoke(entry.id, entry.input, { ...entry.caller, actor: 'user', origin: 'renderer', scope: 'workspace', turn: 'turn' });
    assert.equal(cards.length, 0);
    assert.equal(trashed(), 1);
  });
}

test('undo.apply: a declined assistant undo of a duplicate names the copy and keeps it', async () => {
  let trashed = 0;
  const { registry, cards } = setup({ id: 'doc.duplicate', title: '', name: /./u, input: {},
    bind: (sink) => office(sink, () => { trashed += 1; }, 'doc.duplicate') });
  registerActivityHistory<CalendarCaller>(ports({ now: () => 0, registry, list: () => [], listForChat: () => [], redactTool: (value: unknown) => value }));
  const caller: CalendarCaller = ports({ actor: 'agent', origin: 'ai-run', scope: 'other', turn: 'turn', historyAccess: () => true });
  await registry.invoke('doc.duplicate', { officeId: uuid, revision: 1 }, caller);
  await assert.rejects(registry.invoke('undo.apply', {}, caller));
  assert.equal(cards.length, 1);
  assert.equal(cards[0]?.title, 'Undo and move to Trash?');
  assert.match(cards[0]?.detail ?? '', /Document: Lease draft/u);
  assert.equal(trashed, 0);
});

test('visualization.change: the card for a chart with no name or title uses the row names the list shows', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE saved_visualizations (id TEXT PRIMARY KEY, spec TEXT NOT NULL, trashed_at INTEGER, view_id TEXT,
    name TEXT, description TEXT, notes TEXT) STRICT`);
  db.prepare('INSERT INTO saved_visualizations (id, spec) VALUES (?, ?)').run(uuid,
    JSON.stringify({ chart: { style: 'bar', rows: [{ name: 'Jan', value: 12 }, { name: 'Feb', value: 18 }] } }));
  const charts = createSavedCharts({ db, changed: () => {}, newId: randomUUID, views: ports({}) });
  const { registry, cards } = setup({ id: 'visualization.change', title: '', name: /./u, input: {},
    bind: (sink) => registerSavedChartCommands<CalendarCaller>(ports(sink), charts) });
  await assert.rejects(registry.invoke('visualization.change', { action: 'trash', id: uuid },
    ports({ actor: 'agent', origin: 'ai-run', scope: 'other', turn: 'turn' })));
  assert.match(cards[0]?.detail ?? '', /^Jan, Feb\n/u);
});

test('Office file creation can be undone after undoing a rename in the same turn', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE notes (id TEXT, title TEXT, updated_at INTEGER); CREATE TABLE desktop_library_documents (id TEXT, title TEXT, body TEXT)');
  const catalog = bindOfficeCatalog(ports<Parameters<typeof bindOfficeCatalog>[0]>({ db, engine: { open: () => {} }, changed: () => {}, fromMarkdown: (text: string) => text }));
  const editors = { officeItem: catalog.get, createDocument: catalog.createDocument,
    officeRequest: (request: Parameters<typeof catalog.request>[0]) => catalog.request(request, () => assert.fail('Unexpected content read')) };
  const registry = new CommandRegistry<CalendarCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true });
  officeCatalog<CalendarCaller>(ports({ editors, chatRun: () => ({ runId: 'run', signal }), chatForRun: () => 'chat',
    editorScope: () => undefined, undo: () => ({ info: { id: 'unused' } }) }))
    .filter(({ info }) => ['doc.create', 'doc.rename'].includes(info.id)).forEach((entry) => registry.register(entry));
  registerActivityHistory<CalendarCaller>(ports({ now: () => 0, registry, list: () => [], listForChat: () => [], redactTool: (value: unknown) => value }));
  const caller: CalendarCaller = ports({ actor: 'agent', origin: 'ai-run', scope: 'office', turn: 'write', historyAccess: () => true });
  const { id, revision } = ports<typeof lease>(await registry.invoke('doc.create', { title: 'First draft', markdown: 'Draft body' }, caller));
  await registry.invoke('doc.rename', { id, revision, title: 'Renamed' }, caller);
  await registry.invoke('undo.apply', {}, { ...caller, turn: 'undo' });
  assert.equal(catalog.get(id).trashed, true);
  assert.equal(catalog.get(id).title, 'First draft');
});

test('undoing a quick note keeps the title the owner gave it on the Notes page', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE notes (id TEXT, title TEXT, updated_at INTEGER); CREATE TABLE desktop_library_documents (id TEXT, title TEXT, body TEXT)');
  const titleOf = (id: string) => (db.prepare('SELECT title FROM notes WHERE id=?').get(id) as { title: string }).title;
  const notes = {
    create: ({ title }: { title: string }) => {
      const id = randomUUID();
      db.prepare('INSERT INTO notes VALUES (?,?,0)').run(id, title);
      return { id, title, revision: 1 };
    },
    notes: { get: ({ id }: { id: string }) => ({ id, title: titleOf(id), revision: 1, updatedAt: 0 }) },
    mutate: ({ id, title }: { id: string; title: string }) => { db.prepare('UPDATE notes SET title=? WHERE id=?').run(title, id); },
  };
  const catalog = bindOfficeCatalog(ports<Parameters<typeof bindOfficeCatalog>[0]>({ db, notes, engine: { open: () => {} }, changed: () => {},
    fromMarkdown: (text: string) => text, toMarkdown: (text: string) => text }));
  const editors = { officeItem: catalog.get, createDocument: catalog.createDocument,
    officeRequest: (request: Parameters<typeof catalog.request>[0]) => catalog.request(request, () => assert.fail('Unexpected content read')) };
  const registry = new CommandRegistry<CalendarCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true });
  officeCatalog<CalendarCaller>(ports({ editors, chatRun: () => ({ runId: 'run', signal }), chatForRun: () => 'chat',
    editorScope: () => undefined, undo: () => ({ info: { id: 'unused' } }) }))
    .filter(({ info }) => ['doc.create', 'doc.rename'].includes(info.id)).forEach((entry) => registry.register(entry));
  registerActivityHistory<CalendarCaller>(ports({ now: () => 0, registry, list: () => [], listForChat: () => [], redactTool: (value: unknown) => value }));
  const caller: CalendarCaller = ports({ actor: 'agent', origin: 'ai-run', scope: 'office', turn: 'write', historyAccess: () => true });
  const create = async (turn: string) => ports<typeof lease>(await registry.invoke('doc.create',
    { title: 'Original', markdown: 'Draft body', quickNote: true }, { ...caller, turn }));

  const created = await create('write');
  notes.mutate({ id: created.id, title: 'Owner edit' });
  await registry.invoke('undo.apply', {}, { ...caller, turn: 'undo' });
  assert.equal(catalog.get(created.id).trashed, true);
  assert.equal(titleOf(created.id), 'Owner edit');

  const renamed = await create('write-again');
  await registry.invoke('doc.rename', { id: renamed.id, revision: renamed.revision, title: 'Renamed' }, { ...caller, turn: 'rename' });
  assert.equal(titleOf(renamed.id), 'Renamed');
  notes.mutate({ id: renamed.id, title: 'Owner edit' });
  const undone = ports<{ undone: string[]; skipped: unknown[] }>(await registry.invoke('undo.apply', {}, { ...caller, turn: 'undo-rename' }));
  assert.deepEqual([undone.undone, undone.skipped.length], [[], 1]);
  assert.equal(titleOf(renamed.id), 'Owner edit');

  // The Notes page allows longer titles than Office used to.
  const long = await create('write-long');
  const longTitle = 'Long '.repeat(32).trim();
  notes.mutate({ id: long.id, title: longTitle });
  assert.equal(catalog.get(long.id).title, longTitle);
  await registry.invoke('doc.rename', { id: long.id, revision: long.revision, title: 'Short' }, { ...caller, turn: 'rename-long' });
  await registry.invoke('undo.apply', {}, { ...caller, turn: 'undo-long' });
  assert.equal(titleOf(long.id), longTitle);
});
