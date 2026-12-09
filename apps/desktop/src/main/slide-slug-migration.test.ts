import { deepStrictEqual, strictEqual } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openSlideDecks } from '@difm/documents/adapters';
import { migrateSlideSlugs } from './slide-slug-migration.ts';

test('the slide migration backfills old rows, keeps renamed slugs and preserves UUID lookup', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const deckId = '22000000-0000-4000-8000-000000000001';
    const old = openSlideDecks({ db, changed: () => {} });
    const add = db.prepare('INSERT INTO office_slide_decks (id, revision, draft, history) VALUES (?, 1, ?, ?)');
    add.run(deckId, JSON.stringify({ title: 'Q3 Launch Deck', theme: 'paper', slides: [] }), '[]');
    old.create({ title: 'Q3 Launch Deck' });
    await migrateSlideSlugs({ db, file: ':memory:' });
    await migrateSlideSlugs({ db, file: ':memory:' });
    const store = openSlideDecks({ db, changed: () => {} });
    deepStrictEqual(store.list().map(({ slug }) => slug), ['q3-launch-deck-2', 'q3-launch-deck']);
    const renamed = store.edit({ id: deckId, revision: 1, type: 'rename', title: 'Launch Review' });
    strictEqual(renamed.slug, 'launch-review');
    for (const id of [deckId, 'q3-launch-deck', 'launch-review']) {
      strictEqual(store.get({ id }).id, deckId);
      strictEqual(store.get({ id }).slug, 'launch-review');
    }
    strictEqual(store.create({ title: 'Q3 Launch Deck' }).slug, 'q3-launch-deck-3');
  } finally {
    db.close();
  }
});

test('migrating a blank database inserts no deck or alias rows', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    await migrateSlideSlugs({ db, file: ':memory:' });
    strictEqual(db.prepare('SELECT count(*) AS total FROM office_slide_decks').get()?.total, 0);
    strictEqual(db.prepare('SELECT count(*) AS total FROM office_slide_deck_aliases').get()?.total, 0);
  } finally {
    db.close();
  }
});
