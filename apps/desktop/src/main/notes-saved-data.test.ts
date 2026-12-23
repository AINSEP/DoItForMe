import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createTrashService, initializeTrash, registerTrashTable } from '@difm/admin/adapters';
import { openNotesHost } from './testing/notes-host.ts';

// Frozen copy of the schema installed profiles already hold (including the later `sticky` column).
const savedSchema = `
  CREATE TABLE notes (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL CHECK(json_valid(tags)),
    revision INTEGER NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE notes_links (
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('note', 'task', 'pdf', 'document')),
    target_id TEXT NOT NULL,
    PRIMARY KEY (note_id, kind, target_id)
  ) STRICT;
  CREATE INDEX notes_links_target ON notes_links(kind, target_id);
  CREATE VIRTUAL TABLE notes_fts USING fts5(
    title, body, tags, content='notes', content_rowid='rowid', tokenize='unicode61'
  );
  CREATE TRIGGER notes_fts_insert AFTER INSERT ON notes BEGIN
    INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
  END;
  CREATE TRIGGER notes_fts_update AFTER UPDATE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
    INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
  END;
  CREATE TRIGGER notes_fts_delete AFTER DELETE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
  END;
  ALTER TABLE notes ADD COLUMN sticky TEXT CHECK (sticky IS NULL OR json_valid(sticky));
`;

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const [plain, tagged, pinned, loose, trashed, unicode] = [1, 2, 3, 4, 5, 6].map(id) as [string, string, string, string, string, string];
const bounds = { x: 10, y: 20, width: 300, height: 240 };
const made = [
  [plain, 'Plain note', 'Oats and pears', '[]', 3, 100, null],
  [tagged, 'Tagged note', 'Quarterly walnut plan', '["work","planning"]', 2, 200, null],
  [pinned, 'Call the plumber', 'Call the plumber', '[]', 4, 300, JSON.stringify({ color: 'pink', order: 0, pinned: true, bounds })],
  [loose, 'Water plants', 'Water plants', '[]', 1, 400, JSON.stringify({ color: 'green', order: 1, pinned: false })],
  [trashed, 'Old draft', 'Obsolete hazelnut', '["old"]', 5, 500, null],
  [unicode, 'Canción 東京', 'Mañana café — 🌮 naïve', '["año"]', 1, 600, null],
] as const;

function seed(file: string) {
  const db = new DatabaseSync(file);
  db.exec(savedSchema);
  const note = db.prepare('INSERT INTO notes(id, title, body, tags, revision, updated_at, sticky) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const row of made) note.run(...row);
  const link = db.prepare('INSERT INTO notes_links(note_id, kind, target_id) VALUES (?, ?, ?)');
  link.run(plain, 'note', tagged);
  link.run(tagged, 'note', plain);
  link.run(tagged, 'task', id(90));
  initializeTrash(db);
  const trash = createTrashService({ db, retention: () => 'never', changed: () => {}, now: () => 1000 });
  registerTrashTable(trash, 'note', db, 'notes', { title: 'title', kind: "CASE WHEN sticky IS NULL THEN 'Note' ELSE 'Sticky' END" });
  trash.move('note', [trashed], { actor: 'user' });
  db.close();
}

const dump = (db: DatabaseSync) => ({
  notes: db.prepare('SELECT rowid, * FROM notes ORDER BY rowid').all(),
  links: db.prepare('SELECT rowid, * FROM notes_links ORDER BY rowid').all(),
  trash: db.prepare('SELECT * FROM trash_items ORDER BY id').all(),
  schema: db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'notes%' ORDER BY name").all(),
});

// SQLite rows have no prototype; compare their fields.
const plainRows = <T extends object>(rows: T[]) => rows.map((row) => ({ ...row }));

function assertReadsBack({ wiring, trash }: Awaited<ReturnType<typeof openNotesHost>>) {
  const { notes } = wiring.service;
  for (const [noteId, title, body, tags, revision, updatedAt, sticky] of made) {
    if (noteId === trashed || sticky) continue;
    const note = notes.get({ id: noteId });
    assert.deepEqual([note.title, note.body, note.tags, note.revision, note.updatedAt], [title, body, JSON.parse(tags), revision, updatedAt]);
  }
  assert.deepEqual(plainRows(notes.get({ id: plain }).links), [{ kind: 'note', id: tagged }]);
  assert.deepEqual(plainRows(notes.get({ id: tagged }).links), [{ kind: 'note', id: plain }, { kind: 'task', id: id(90) }]);
  assert.deepEqual(notes.backlinks({ kind: 'note', id: plain }).map((note) => note.id), [tagged]);
  assert.deepEqual(notes.backlinks({ kind: 'note', id: tagged }).map((note) => note.id), [plain]);
  assert.deepEqual(notes.find({ query: '' }).notes.map((note) => note.id), [unicode, loose, pinned, tagged, plain]);
  assert.deepEqual(notes.find({ query: 'walnut plan' }).notes.map((note) => note.id), [tagged]);
  assert.deepEqual(notes.find({ query: 'canción 東京 año' }).notes.map((note) => note.id), [unicode]);
  assert.deepEqual(notes.find({ query: 'hazelnut' }).notes, []);
  assert.deepEqual(wiring.stickies.list(), [
    { id: pinned, title: 'Call the plumber', text: 'Call the plumber', revision: 4, color: 'pink', order: 0, pinned: true, bounds },
    { id: loose, title: 'Water plants', text: 'Water plants', revision: 1, color: 'green', order: 1, pinned: false },
  ]);
  assert.deepEqual(wiring.stickies.pinned().map((note) => note.id), [pinned]);
  assert.deepEqual(wiring.stickies.list('plumber').map((note) => note.id), [pinned]);
  assert.deepEqual(trash.list().map(({ title, kind }) => [title, kind]), [['Old draft', 'Note']]);
}

test('notes and stickies saved by earlier releases open unchanged, twice', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'difm-notes-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'app.sqlite');
  seed(file);
  const raw = new DatabaseSync(file);
  const before = dump(raw);
  raw.close();
  for (let pass = 0; pass < 2; pass++) {
    const opened = await openNotesHost(file);
    assertReadsBack(opened);
    assert.deepEqual(dump(opened.db), before);
    opened.db.close();
  }
});
