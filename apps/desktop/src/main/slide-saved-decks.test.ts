// The fixture is a made-up database written by the slide engine this app had before it moved to @jini-ai/office.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openSlideDecks, openSlideMarkups } from '@difm/documents/adapters';
import { createRouteAddresses } from './route-addresses.ts';
import { migrateSlideSlugs } from './slide-slug-migration.ts';

type Row = Record<string, string | number | null>;
type Saved = { schema: { type: string; name: string; sql: string }[]; rows: Record<string, Row[]> };
const saved = JSON.parse(readFileSync(new URL('./test-fixtures/saved-decks.json', import.meta.url), 'utf8')) as Saved;

/** Tables and rows go in first, so the triggers do not record the fixture's own rows a second time. */
function restore() {
  // Rows load table by table, so an alias can arrive before its deck.
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  for (const { sql } of saved.schema.filter(({ type }) => type === 'table')) db.exec(sql);
  for (const [table, rows] of Object.entries(saved.rows)) {
    for (const { rowid_, ...row } of rows) {
      const names = ['rowid', ...Object.keys(row)];
      db.prepare(`INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
        .run(rowid_!, ...Object.values(row));
    }
  }
  for (const { sql } of saved.schema.filter(({ type }) => type !== 'table')) db.exec(sql);
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

function dump(db: DatabaseSync): Saved {
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as { name: string }[];
  const schema = db.prepare('SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name').all() as Saved['schema'];
  const rows = Object.fromEntries(tables.map(({ name }) => name).sort()
    .map((name) => [name, db.prepare(`SELECT rowid AS rowid_, * FROM "${name}" ORDER BY rowid`).all()]));
  return JSON.parse(JSON.stringify({ schema, rows })) as Saved;
}

async function open(db: DatabaseSync) {
  await migrateSlideSlugs({ db, file: ':memory:' });
  await createRouteAddresses({ db, file: ':memory:', chatDb: new DatabaseSync(':memory:'), chatFile: ':memory:' });
  return { store: openSlideDecks({ db, changed: () => {} }), markups: openSlideMarkups(db) };
}

const expected = { schema: [...saved.schema].sort((a, b) => a.name < b.name ? -1 : 1), rows: saved.rows };
const deckId = (db: DatabaseSync, slug: string) =>
  (db.prepare('SELECT id FROM office_slide_decks WHERE slug = ?').get(slug) as { id: string }).id;

test('opening saved decks twice leaves the schema and every row as they were', async (t) => {
  const db = restore();
  t.after(() => db.close());
  assert.deepEqual(dump(db), expected);
  for (let time = 0; time < 2; time++) {
    const { store, markups } = await open(db);
    for (const { id } of store.list()) {
      const deck = store.get({ id });
      for (const slide of deck.slides) markups.get({ id, revision: deck.revision, slideId: slide.id });
    }
    assert.deepEqual(dump(db), expected);
  }
});

test('a rename keeps the old address, and a new deck cannot take it', async (t) => {
  const db = restore();
  t.after(() => db.close());
  const { store } = await open(db);
  const deck = store.get({ id: 'garden-plan' });
  assert.equal(deck.slug, 'allotment-plan');
  const renamed = store.edit({ type: 'rename', id: deck.id, revision: deck.revision, title: 'Plot plan' });
  assert.equal(renamed.slug, 'plot-plan');
  for (const address of ['garden-plan', 'allotment-plan', 'plot-plan', deck.id]) assert.equal(store.get({ id: address }).id, deck.id);
  assert.equal(store.create({ title: 'Garden plan' }).slug, 'garden-plan-2');
});

test('saved history undoes twenty times and no further, and a new edit keeps twenty steps', async (t) => {
  const db = restore();
  t.after(() => db.close());
  const { store } = await open(db);
  let deck = store.get({ id: 'twenty-steps' });
  const { id } = deck;
  const stored = () => db.prepare('SELECT draft, history FROM office_slide_decks WHERE id = ?').get(id) as { draft: string; history: string };
  const before = stored();
  deck = store.edit({ type: 'update_slide', id, revision: deck.revision, slideId: deck.slides[0]!.id, patch: { notes: 'Step 23' } });
  const history = JSON.parse(stored().history) as unknown[];
  assert.equal(history.length, 20);
  assert.equal(JSON.stringify(history.at(-1)), before.draft);
  for (let step = 0; step < 20; step++) deck = store.edit({ type: 'undo', id, revision: deck.revision });
  assert.equal(deck.slides[0]!.content.notes, 'Step 3');
  assert.equal(deck.canUndo, false);
  assert.throws(() => store.edit({ type: 'undo', id, revision: deck.revision }), /no deck changes to undo/u);
});

test('a deck saved without an address, its style and its review markup still read and save', async (t) => {
  const db = restore();
  t.after(() => db.close());
  const { store, markups } = await open(db);
  const old = store.get({ id: '30000000-0000-4000-8000-000000000001' });
  assert.equal(old.slug, undefined);
  assert.equal(store.edit({ type: 'apply_theme', id: old.id, revision: old.revision, theme: 'fern' }).slug, 'no-address-yet');

  const designed = store.get({ id: deckId(db, 'designed-deck') });
  assert.equal(store.edit({ type: 'set_style', id: designed.id, revision: designed.revision, style: {} }).revision, designed.revision);
  assert.equal(markups.get({ id: designed.id, revision: 1, slideId: designed.slides[0]!.id })?.note, 'Move the title up');
  assert.deepEqual(store.get({ id: 'chart-deck' }).slides[0]!.content, { layout: 'chart', title: 'Harvest', notes: '',
    source: { reference: 'LIB:00000000-0000-4000-8000-0000000000a2', worksheet: 'Crops', range: 'A1:B4', headers: true } });
});
