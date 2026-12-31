import { createDeckStore as createOfficeStore, type DeckDeleteRequest } from '@jini-ai/office/slides';
import { CommandRefusal } from '@difm/commands';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { allocateRecordSlug, type DeckDraft, type DeckSummary, type DeckTarget, type TrashActor } from '@difm/contracts';
import { createDeckStore, type DeckPersistence, type DeckStore, staleDeck } from '../../core/deck-store.js';
import { sanitizeSlide, sanitizeStyle } from './static-html.js';

export function sqliteDeckPersistence(db: DatabaseSync): DeckPersistence {
  db.exec(`CREATE TABLE IF NOT EXISTS office_slide_decks (
    id TEXT PRIMARY KEY, revision INTEGER NOT NULL, draft TEXT NOT NULL, history TEXT NOT NULL
  ) STRICT`);
  const slugged = db.prepare('PRAGMA table_info(office_slide_decks)').all().some(({ name }) => name === 'slug');
  // Plain `?` only: node:sqlite in the app's runtime (Node 24.2, Electron 43) rejects a reused `?1` with
  // "column index out of range", so every slugged deck read failed while newer CI Node passed.
  const select = db.prepare(slugged ? `SELECT id, revision, draft, history, slug FROM office_slide_decks
    WHERE id = ? OR slug = ? OR id = (SELECT deck_id FROM office_slide_deck_aliases WHERE slug = ?)
    ORDER BY id = ? DESC LIMIT 1` : 'SELECT id, revision, draft, history FROM office_slide_decks WHERE id = ?');
  const list = db.prepare(`SELECT id, revision, ${slugged ? 'slug,' : ''} json_extract(draft, '$.title') AS title,
    json_extract(draft, '$.theme') AS theme, json_array_length(draft, '$.slides') AS slideCount
    FROM office_slide_decks ORDER BY rowid DESC`);
  const insert = db.prepare(slugged
    ? 'INSERT INTO office_slide_decks (id, revision, draft, history, slug) VALUES (?, 1, ?, ?, ?)'
    : 'INSERT INTO office_slide_decks (id, revision, draft, history) VALUES (?, 1, ?, ?)');
  const update = db.prepare(slugged
    ? 'UPDATE office_slide_decks SET draft = ?, history = ?, slug = ?, revision = revision + 1 WHERE id = ? AND revision = ?'
    : 'UPDATE office_slide_decks SET draft = ?, history = ?, revision = revision + 1 WHERE id = ? AND revision = ?');
  const slugOwner = slugged ? db.prepare(`SELECT id FROM office_slide_decks WHERE slug = ?
    UNION ALL SELECT deck_id FROM office_slide_deck_aliases WHERE slug = ?`) : undefined;
  const slugFor = (id: string, title: string) => allocateRecordSlug(title, 'deck',
    (candidate) => Boolean(slugOwner?.all(candidate, candidate).some((row) => row.id !== id)));
  const read = ({ id }: { id: string }) => {
    const row = select.get(...(slugged ? [id, id, id, id] : [id])) as (DeckTarget & { draft: string; history: string; slug?: string | null }) | undefined;
    return row && { id: row.id, draft: JSON.parse(row.draft) as DeckDraft, history: JSON.parse(row.history) as DeckDraft[],
      revision: row.revision, ...(row.slug && { slug: row.slug }) };
  };
  return {
    read,
    insert: (id, draft) => { insert.run(id, JSON.stringify(draft), '[]', ...(slugged ? [slugFor(id, draft.title)] : [])); },
    update: ({ id, revision }, draft, history) => {
      const before = read({ id });
      const slug = before?.slug && before.draft.title === draft.title ? before.slug : slugFor(id, draft.title);
      return Boolean(update.run(JSON.stringify(draft), JSON.stringify(history), ...(slugged ? [slug] : []), id, revision).changes);
    },
    list: () => (list.all() as DeckSummary[]).map(({ slug, ...row }) => ({ ...row, ...(slug && { slug }) })),
  };
}

export type DeckTrash = (id: string, actor: TrashActor, verify: () => void) => void;

function bindDeckDelete({ storage, trash }: { storage: DeckPersistence; trash?: DeckTrash }) {
  return function deleteDeck(target: Pick<DeckDeleteRequest, 'deckId' | 'expectedRevision'>, actor: TrashActor) {
    if (!trash) throw new CommandRefusal('UNAVAILABLE', 'Deck Trash is unavailable.');
    // Bind the actor per call. Trash owns the transaction and publishes the change on move and restore.
    const office = createOfficeStore({ storage, newId: randomUUID, sanitizer: { sanitizeSlide, sanitizeStyle }, changed: () => {}, trash: ({ deckId, expectedRevision }) => {
      trash(deckId, actor, () => {
        if (storage.read({ id: deckId })?.revision !== expectedRevision) throw staleDeck();
      });
      return true;
    } });
    office.deleteDeck({ ...target, workspaceId: office.workspaceId });
  };
}

export function openSlideDecks({ db, changed, trash }: { trash?: DeckTrash; db: DatabaseSync; changed: () => void }): DeckStore {
  const storage = sqliteDeckPersistence(db);
  const store = createDeckStore({ storage, changed, newId: randomUUID, sanitizer: { sanitizeSlide, sanitizeStyle } });
  return { ...store, deleteDeck: bindDeckDelete({ storage, trash }) };
}
