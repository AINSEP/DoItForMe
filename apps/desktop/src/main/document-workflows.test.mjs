import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bindOfficeCatalog, openNotesOffice } from '@difm/notes-office/adapters';
import { createNodeSheetCodec, writeSheetRows } from '@difm/sheets/node';
import { bindPageGrants } from '@difm/views-design/adapters';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';

function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  return db;
}

function office(t) {
  const db = database(t);
  const trashed = [];
  const notes = openNotesOffice({
    db, client: sqliteClient({ db, file: ':memory:' }), transaction: ({ work }) => sqliteTransaction({ db, work }),
    now: Date.now, newId: randomUUID, liveNote: () => '1', liveDocument: '1', changed() {},
    pdfs: { list: () => [] }, moveToTrash: (kind, id) => trashed.push([kind, id]),
  });
  const opened = [];
  const catalog = bindOfficeCatalog({ db, notes, changed() {}, library: { list: () => ({ items: [], more: false }) },
    engine: { open: (key, content) => opened.push({ key, content }) },
    fromMarkdown: (text) => '<p>' + text + '</p>', toMarkdown: (html) => html.slice(3, -4),
  });
  return { notes, catalog, opened, trashed };
}

test('a note added after Office starts opens under the same ID and an Office rename keeps its body', async (t) => {
  const { catalog, notes } = office(t);
  const note = notes.create({ title: 'Agenda', body: 'Bring a map', tags: [], links: [] });
  const item = catalog.get(note.id);
  assert.equal(item.quickNote, true);
  assert.equal(catalog.block(note.id).reference, 'NOTE:' + note.id);
  await catalog.request({ type: 'rename', id: note.id, revision: item.revision, title: 'Meeting' });
  const saved = notes.notes.get(note);
  assert.equal(saved.title, 'Meeting');
  assert.equal(saved.body, 'Bring a map');
});

test('a stale removal cannot trash a note after an append and a missing link saves no new note', (t) => {
  const { notes, trashed } = office(t);
  const note = notes.create({ title: 'Plans', body: 'First', tags: [], links: [] });
  const { id, revision } = note;
  notes.notes.append({ id, revision, markdown: 'Second' });
  assert.throws(() => notes.mutate({ operation: 'remove', id, revision }), /changed/u);
  assert.deepEqual(trashed, []);
  assert.match(notes.notes.get({ id }).body, /First\s+Second/u);
  assert.throws(() => notes.create({ title: 'Orphan', body: '', tags: [], links: [{ kind: 'pdf', id: randomUUID() }] }), /unavailable/u);
  assert.deepEqual(notes.notes.find({ query: 'Orphan' }).notes, []);
});

test('Office excludes trashed documents from active search and restores the original editor reference', async (t) => {
  const { catalog } = office(t);
  const { id, revision } = catalog.createDocument('Itinerary', 'City');
  const block = catalog.block(id);
  const list = { type: 'list', kind: 'Document', search: 'ITIN' };
  await catalog.request({ type: 'trash', id, revision, trashed: true });
  assert.deepEqual(await catalog.request(list), []);
  const [removed] = await catalog.request({ ...list, trash: true });
  await assert.rejects(catalog.request({ type: 'open', id }), /Restore/u);
  await catalog.request({ type: 'trash', id, revision: removed.revision, trashed: false });
  assert.deepEqual(catalog.block(id), block);
});

test('duplicating a quick note waits for suggestions to be resolved and creates independent content', async (t) => {
  const { catalog, opened, notes } = office(t);
  const source = catalog.createDocument('Packing', 'Original', true);
  const request = { type: 'duplicate', id: source.id, revision: source.revision };
  const content = { kind: 'Document', html: '<p>Reviewed</p>' };
  await assert.rejects(catalog.request(request, async () => ({ content, pending: 1 })), /suggestions/u);
  assert.equal(opened.length, 1);
  const copy = await catalog.request(request, async () => ({ content, pending: 0 }));
  assert.notEqual(copy.id, source.id);
  assert.equal(notes.notes.get(copy).body, 'Reviewed');
  assert.equal(notes.notes.get(source).body, 'Original');
});

test('a missing worksheet cancels a batch of XLSX changes and a corrected retry updates only the new copy', async () => {
  const codec = createNodeSheetCodec({});
  const bytes = await writeSheetRows({ columns: ['Count'], rows: [[3]] });
  const input = { format: 'xlsx', bytes };
  const edit = { sheet: 'Extracted data', row: 1, column: 0, value: 5 };
  await assert.rejects(codec.save({ ...input, edits: [edit, { ...edit, sheet: 'Removed' }] }), /no longer exists/u);
  const updated = await codec.save({ ...input, edits: [edit] });
  assert.equal((await codec.open(input))[0].cells[1].value, 3);
  assert.equal((await codec.open({ ...input, bytes: updated }))[0].cells[1].value, 5);
});

test('empty and damaged workbooks fail without blocking the next valid import', async () => {
  const codec = createNodeSheetCodec({});
  for (const bytes of [new Uint8Array(), Uint8Array.of(1, 2, 3)]) {
    await assert.rejects(codec.open({ format: 'xlsx', bytes }));
  }
  const bytes = await writeSheetRows({ columns: ['Title'], rows: [['A']] });
  const [sheet] = await codec.open({ format: 'xlsx', bytes });
  assert.equal(sheet.cells.at(-1).value, 'A');
});

test('saved page approval follows only the reviewed version and permissions and can be revoked after reopening', (t) => {
  const db = database(t);
  const grants = bindPageGrants(db);
  const page = { qualifiedId: 'sample:overview', digest: 'first', requiresPermissions: ['notes.read'] };
  grants.set(page, true);
  const reopened = bindPageGrants(db);
  assert.equal(reopened.allows(page), true);
  assert.equal(reopened.allows({ ...page, digest: 'second' }), false);
  assert.equal(reopened.allows({ ...page, requiresPermissions: ['notes.read', 'tasks.read'] }), false);
  assert.throws(() => reopened.set({ ...page, digest: undefined }, true), /unavailable/u);
  assert.equal(grants.allows(page), true);
  reopened.set(page, false);
  assert.equal(grants.allows(page), false);
});
