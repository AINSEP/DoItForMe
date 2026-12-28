// The fixture is a made-up database written by the slide engine this app had before it moved to @jini-ai/office.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { z } from 'zod';
import { CommandRegistry } from '@difm/commands';
import { deckStyle, deckTheme, slideContent, type DeckDraft } from '@difm/contracts';
import { openSlideDecks, openSlideMarkups } from '@difm/documents/adapters';
import { registerDeckCommands } from '@difm/documents/tools';
import { createSlideDocuments } from '@jini-ai/office/slides/html';
import type { CommandCaller } from './commands/service.ts';
import { createRouteAddresses } from './route-addresses.ts';
import { migrateSlideSlugs } from './slide-slug-migration.ts';

type Row = Record<string, string | number | null>;
type Saved = { schema: { type: string; name: string; sql: string }[]; rows: Record<string, Row[]> };
const saved = JSON.parse(readFileSync(new URL('./test-fixtures/saved-decks.json', import.meta.url), 'utf8')) as Saved;

/** Tables and rows go in first, so the triggers do not record the fixture's own rows a second time. */
function restore(fixture: Saved = saved) {
  // Rows load table by table, so an alias can arrive before its deck.
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  for (const { sql } of fixture.schema.filter(({ type }) => type === 'table')) db.exec(sql);
  for (const [table, rows] of Object.entries(fixture.rows)) {
    for (const { rowid_, ...row } of rows) {
      const names = ['rowid', ...Object.keys(row)];
      db.prepare(`INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
        .run(rowid_!, ...Object.values(row));
    }
  }
  for (const { sql } of fixture.schema.filter(({ type }) => type !== 'table')) db.exec(sql);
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

// Written by `main`'s own store, review markup and address migrations, with every slide layout.
const fromMain = JSON.parse(readFileSync(new URL('./test-fixtures/saved-decks-from-main.json', import.meta.url), 'utf8')) as Saved;

for (const [name, fixture] of [['the first engine', saved], ['main', fromMain]] as const) {
  test(`opening and drawing decks saved by ${name} twice leaves the schema and every row as they were`, async (t) => {
    const db = restore(fixture);
    t.after(() => db.close());
    const unchanged = { schema: [...fixture.schema].sort((a, b) => a.name < b.name ? -1 : 1), rows: fixture.rows };
    assert.deepEqual(dump(db), unchanged);
    const documents = createSlideDocuments({ compileCss: async () => '',
      assets: { chart: async () => ({ series: 'S', points: [{ label: 'a', value: 1 }] }), image: async () => new Uint8Array([0x89, 0x50]) } });
    for (let time = 0; time < 2; time++) {
      const { store, markups } = await open(db);
      for (const { id } of store.list()) {
        const deck = store.get({ id });
        for (const [index, slide] of deck.slides.entries()) {
          markups.get({ id, revision: deck.revision, slideId: slide.id });
          await documents(deck, index);
        }
      }
      assert.deepEqual(dump(db), unchanged);
    }
  });
}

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

/** Every editing command the app has, run the way the Slides page runs them. */
async function editEveryWay(store: Awaited<ReturnType<typeof open>>['store']) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  const unused = (): never => assert.fail('not used');
  registerDeckCommands({ registry, store, navigate: () => {}, setWorkspace: () => {}, documents: unused, exportFile: unused,
    renderer: { capture: unused, render: unused }, assets: { chart: unused, image: unused, authorize: unused },
    presentations: { open: unused, read: unused, saveImages: unused } });
  const user = { actor: 'user', origin: 'renderer', scope: 'ui', turn: 'turn' } as CommandCaller;
  const run = async (id: string, input: object) => await registry.invoke(`deck.${id}`, input, user) as ReturnType<typeof store.get>;
  const picture = `LIB:${randomUUID()}`;
  const bare = { title: 'Added', notes: '' };
  let deck = await run('create', { title: 'Made on the new engine', slides: [
    { ...bare, layout: 'chart', source: { reference: picture, worksheet: '', range: 'A1:B3', headers: true } },
    { ...bare, layout: 'image', image: { reference: picture, alt: '' } }] });
  const edit = async (id: string, input: object) => { deck = await run(id, { id: deck.id, revision: deck.revision, ...input }); };
  const slideId = () => deck.slides[0]!.id;
  await edit('add_slide', { slide: { ...bare, layout: 'two-column', left: { heading: 'L', text: '' }, right: { heading: 'R', text: '' } } });
  for (const layout of ['title', 'bullets', 'image', 'two-column', 'chart', 'html']) await edit('update_slide', { slideId: slideId(), patch: { layout } });
  await edit('duplicate_slide', { slideId: slideId() });
  await edit('move_slide', { slideId: slideId(), direction: 'down' });
  await edit('move_to', { slideId: slideId(), position: 1 });
  await edit('remove_slide', { slideId: slideId() });
  await edit('set_style', { style: { footer: '<p>Footer</p>' } });
  await edit('apply_theme', { theme: 'midnight' });
  await edit('rename', { title: 'Renamed on the new engine' });
  await edit('undo', {});
  for (const { id } of saved.rows.office_slide_decks as { id: string }[]) {
    const old = store.get({ id });
    await run('update_slide', { id, revision: old.revision, slideId: old.slides[0]!.id, patch: { notes: 'Edited on the new engine' } });
  }
}

/** The older app validates an edited slide with strict schemas, so one extra stored key would make that slide read-only there. */
test('after every kind of edit the schema is unchanged and each stored deck still fits the format the older app reads', async (t) => {
  const db = restore();
  t.after(() => db.close());
  const { store } = await open(db);
  await editEveryWay(store);
  assert.deepEqual(dump(db).schema, expected.schema);
  const decks = db.prepare('SELECT draft, history FROM office_slide_decks').all() as { draft: string; history: string }[];
  assert.equal(decks.length, saved.rows.office_slide_decks!.length + 1);
  const versions = decks.flatMap(({ draft, history }) => [JSON.parse(draft), ...JSON.parse(history)] as DeckDraft[]);
  for (const { theme, title, slides, style, ...rest } of versions) {
    assert.deepEqual(rest, {});
    assert.equal(typeof title, 'string');
    deckTheme.parse(theme);
    if (style) deckStyle.strict().parse(style);
    for (const { id, content, ...extra } of slides) {
      assert.deepEqual(extra, {});
      assert.equal(typeof id, 'string');
      slideContent.parse(content);
    }
  }
});

/** The snapshot was generated from the app's own slide schemas, before they were built on @jini-ai/office. */
test('the stored slide and style format is the one the previous app reads', () => {
  const previous = JSON.parse(readFileSync(new URL('./test-fixtures/saved-deck-format.json', import.meta.url), 'utf8')) as object;
  const current = { slideContent: z.toJSONSchema(slideContent), deckStyle: z.toJSONSchema(deckStyle), deckTheme: z.toJSONSchema(deckTheme) };
  assert.deepEqual(JSON.parse(JSON.stringify(current)), previous);
});
