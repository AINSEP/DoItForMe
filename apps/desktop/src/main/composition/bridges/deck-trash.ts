import type { DatabaseSync } from 'node:sqlite';
import { allocateRecordSlug, type TrashActor } from '@difm/contracts';
import type { TrashService } from './admin-storage.ts';

type Snapshot = { id: string; revision: number; draft: string; history: string; slug: string; aliases: string[] };

function restoreDeck(db: DatabaseSync, snapshot: string | null) {
  if (!snapshot) throw new Error('The saved deck is missing.');
  const { id, revision, draft, history, slug, aliases } = JSON.parse(snapshot) as Snapshot;
  const owner = db.prepare(`SELECT id FROM office_slide_decks WHERE slug = ?
    UNION ALL SELECT deck_id FROM office_slide_deck_aliases WHERE slug = ?`);
  const taken = (address: string) => Boolean(owner.get(address, address));
  // Another presentation can claim a title while this one is in Trash. Keep its links intact.
  const address = taken(slug) ? allocateRecordSlug(JSON.parse(draft).title, 'deck', taken) : slug;
  db.prepare('INSERT INTO office_slide_decks (id, revision, draft, history, slug) VALUES (?, ?, ?, ?, ?)')
    .run(id, revision, draft, history, address);
  const link = db.prepare('INSERT INTO office_slide_deck_aliases (deck_id, slug) VALUES (?, ?)');
  for (const alias of aliases) if (!taken(alias)) link.run(id, alias);
}

// Snapshot the draft and undo history so all existing deck readers see only live presentations.
export function deckTrash(db: DatabaseSync, trash: TrashService, changed: () => void) {
  const details = db.prepare(`SELECT json_extract(draft, '$.title') AS title, slug, 'Slides' AS kind
    FROM office_slide_decks WHERE id = ?`);
  const read = db.prepare('SELECT id, revision, draft, history, slug FROM office_slide_decks WHERE id = ?');
  const aliases = db.prepare('SELECT slug FROM office_slide_deck_aliases WHERE deck_id = ?');
  const remove = db.prepare('DELETE FROM office_slide_decks WHERE id = ?');
  trash.register('deck', {
    db, changed,
    details: (id) => details.get(id) as { title: string; slug: string; kind: string } | undefined,
    remove: (id) => {
      // The foreign key removes old addresses with the deck, so collect them first.
      const snapshot = JSON.stringify({ ...read.get(id), aliases: aliases.all(id).map((row) => row.slug) });
      remove.run(id);
      return snapshot;
    },
    restore: ({ snapshot }) => restoreDeck(db, snapshot),
    purge: ({ recordId }) => { db.prepare('DELETE FROM office_slide_review_markups WHERE deck_id = ?').run(recordId); },
  });
  return (id: string, actor: TrashActor, verify: () => void) => trash.move('deck', [id], actor, verify);
}
