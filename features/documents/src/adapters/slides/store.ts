import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { DeckDraft, DeckSummary, DeckTarget } from '@difm/contracts';
import { createDeckStore, type DeckPersistence, type DeckStore } from '../../core/deck-store.js';
import { sanitizeSlide, sanitizeStyle } from './static-html.js';

export function sqliteDeckPersistence(db: DatabaseSync): DeckPersistence {
  db.exec(`CREATE TABLE IF NOT EXISTS office_slide_decks (
    id TEXT PRIMARY KEY, revision INTEGER NOT NULL, draft TEXT NOT NULL, history TEXT NOT NULL
  ) STRICT`);
  const select = db.prepare('SELECT id, revision, draft, history FROM office_slide_decks WHERE id = ?');
  const list = db.prepare(`SELECT id, revision, json_extract(draft, '$.title') AS title,
    json_extract(draft, '$.theme') AS theme, json_array_length(draft, '$.slides') AS slideCount
    FROM office_slide_decks ORDER BY rowid DESC`);
  const insert = db.prepare('INSERT INTO office_slide_decks (id, revision, draft, history) VALUES (?, 1, ?, ?)');
  const update = db.prepare('UPDATE office_slide_decks SET draft = ?, history = ?, revision = revision + 1 WHERE id = ? AND revision = ?');
  return {
    read: ({ id }) => {
      const row = select.get(id) as (DeckTarget & { draft: string; history: string }) | undefined;
      return row && { draft: JSON.parse(row.draft) as DeckDraft, history: JSON.parse(row.history) as DeckDraft[], revision: row.revision };
    },
    insert: (id, draft) => { insert.run(id, JSON.stringify(draft), '[]'); },
    update: ({ id, revision }, draft, history) => Boolean(update.run(JSON.stringify(draft), JSON.stringify(history), id, revision).changes),
    list: () => list.all() as DeckSummary[],
  };
}

export function openSlideDecks({ db, changed }: { db: DatabaseSync; changed: () => void }): DeckStore {
  return createDeckStore({ storage: sqliteDeckPersistence(db), changed, newId: randomUUID, sanitizer: { sanitizeSlide, sanitizeStyle } });
}
