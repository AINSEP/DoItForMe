import { deepStrictEqual, equal } from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { hashFromWorkspaceLink, translateRouteHash } from '@difm/contracts';
import { migrateRouteSlugStorage } from './route-slug-migration.ts';
import { openRouteSlugStore } from './route-slug-store.ts';

test('backfill, collisions, rename history, deletion and blank storage', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE records (id TEXT PRIMARY KEY, title TEXT) STRICT');
    await migrateRouteSlugStorage({ db, file: ':memory:' });
    const sources = [{ family: 'action-item', table: 'records', title: 'row.title' }];
    let store = openRouteSlugStore(db, sources);
    equal(db.prepare('SELECT count(*) AS n FROM route_record_slugs').get()?.n, 0);
    db.exec("INSERT INTO records VALUES ('a', 'Café Launch'), ('b', 'Cafe Launch'), ('c', NULL)");
    store = openRouteSlugStore(db, sources);
    deepStrictEqual(store.lookup('action-item', 'c'), { id: 'c', slug: 'untitled-action-item' });
    deepStrictEqual(store.lookup('action-item', 'cafe-launch-2'), { id: 'b', slug: 'cafe-launch-2' });
    db.exec("UPDATE records SET title='Road Map' WHERE id='a'; UPDATE records SET title='Ship It' WHERE id='a'");
    for (const address of ['a', 'cafe-launch', 'road-map', 'ship-it']) {
      deepStrictEqual(store.lookup('action-item', address), { id: 'a', slug: 'ship-it' });
    }
    db.exec("DELETE FROM records WHERE id='a'; INSERT INTO records VALUES ('d', 'Café Launch')");
    equal(store.lookup('action-item', 'road-map'), undefined);
    deepStrictEqual(store.lookup('action-item', 'd'), { id: 'd', slug: 'cafe-launch-3' });
  } finally { db.close(); }
});

test('a title the assistant may not see never becomes a readable address', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT) STRICT');
    await migrateRouteSlugStorage({ db, file: ':memory:' });
    const store = openRouteSlugStore(db, [{ family: 'task', table: 'tasks', title: 'row.title' }],
      { slugTitle: (family, _id, title) => family === 'task' && title?.startsWith('Zebra') ? null : title });
    db.exec("INSERT INTO tasks VALUES ('a', 'Zebra outside title'), ('b', 'Road map')");
    deepStrictEqual(store.lookup('task', 'a'), { id: 'a', slug: 'untitled-task' });
    equal(store.lookup('task', 'zebra-outside-title'), undefined);
    deepStrictEqual(store.lookup('task', 'b'), { id: 'b', slug: 'road-map' });
    db.exec("UPDATE tasks SET title='Call the supplier' WHERE id='a'");
    deepStrictEqual(store.lookup('task', 'a'), { id: 'a', slug: 'call-the-supplier' });
  } finally { db.close(); }
});

const old = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const slug = 'q3-launch';
const routeCases = [
  ['#/slides/:key/present/full/:key', 'deck slide'], ['#/office-docs?id=:key', 'doc'],
  ['#/notes/:key', 'note'], ['#/office-sheets?id=:key', 'sheet'], ['#/sheets/:key', 'library'],
  ['#/pdfs/:key/sign', 'pdf'], ['#/view-:key', 'view'],
  ['#/views?view=:key', 'view'], ['#/tasks?task=:key', 'task'], ['#/tasks-sales?task=:key', 'task'],
  ['#/work-inbox?task=:key', 'task'], ['#/tasks?view=needs-you&task=:key', 'task'], ['#/tasks?view=needs-you&phoneRun=:key', 'phone'], ['#/tasks?panel=stickies&sticky=:key', 'sticky'],
  ['#/folders?folder=:key&item=library%3A:key&tab=viewer', 'folder library'],
  ['#/folders/:key', 'library'], ['#/files/:key', 'library'], ['#/files?item=office%3A:key', 'office'], ['#/library/:key', 'library'], ['#/library-media/:key', 'library'],
  ['#/memory?id=:key', 'memory'], ['#/schedules?run=:key', 'run'],
  ['#/chat?conversation=:key&message=:key&approval=:key', 'chat message approval'],
  ['#/work-inbox?phoneRun=:key', 'phone'], ['#/dashboard?notification=:key', 'notification'],
  ['#/calendar?date=2026-12-08&event=:key', 'event'], ['#/action-items?item=:key&view=details', 'action-item'],
  ['#/playground?tab=saved&chart=:key', 'chart'], ['#/plugin/pack/home?tab=history', ''],
] as const;

for (const [template, families] of routeCases) {
  test('converts ' + template, () => {
    const legacy = template.replaceAll(':key', old);
    const canonical = template.replaceAll(':key', slug);
    const lookup = (_family: string, key: string) => key === old || key === slug ? { id: old, slug } : undefined;
    const translated = translateRouteHash(legacy, lookup, 'slug');
    equal(translated.hash, canonical);
    equal(translated.records.map(({ family }) => family).join(' '), families);
    equal(translateRouteHash(canonical, lookup, 'id').hash, legacy);
    equal(hashFromWorkspaceLink('difm://' + legacy.slice(2)), legacy);
  });
}

test('deck title, slide rename and presenter resolve through the host databases', async () => {
  const { createRouteAddresses } = await import('./route-addresses.ts');
  const { migrateSlideSlugs } = await import('./slide-slug-migration.ts');
  const db = new DatabaseSync(':memory:');
  const chatDb = new DatabaseSync(':memory:');
  const deckId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const slideId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  try {
    await migrateSlideSlugs({ db, file: ':memory:' });
    const draft = (title: string) => JSON.stringify({ title: 'Q3 Launch Deck', slides: [{ id: slideId, content: { title } }] });
    db.prepare("INSERT INTO office_slide_decks(id,revision,draft,history,slug) VALUES (?,1,?,'[]','q3-launch-deck')").run(deckId, draft('First slide'));
    const addresses = await createRouteAddresses({ db, file: ':memory:', chatDb, chatFile: ':memory:' });
    deepStrictEqual({ ...addresses.lookup('deck', 'Q3 Launch Deck') }, { id: deckId, slug: 'q3-launch-deck' });
    const legacy = '#/slides/' + deckId + '/present/audience/' + slideId;
    equal(addresses.translate(legacy).canonical, '#/slides/q3-launch-deck/present/audience/first-slide');
    db.prepare('UPDATE office_slide_decks SET draft = ? WHERE id = ?').run(draft('Revised'), deckId);
    const oldAlias = addresses.translate('#/slides/q3-launch-deck/present/audience/first-slide');
    equal(oldAlias.canonical, '#/slides/q3-launch-deck/present/audience/revised');
    equal(oldAlias.internal, legacy);
  } finally { db.close(); chatDb.close(); }
});
