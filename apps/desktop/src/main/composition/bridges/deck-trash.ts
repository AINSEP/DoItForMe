import type { DatabaseSync } from 'node:sqlite';
import { deckTrashCollection } from '@difm/documents/adapters';
import type { TrashActor } from '@difm/contracts';
import type { TrashService } from './admin-storage.ts';

export function deckTrash(db: DatabaseSync, trash: TrashService, changed: () => void) {
  const details = db.prepare(`SELECT json_extract(draft, '$.title') AS title, slug, 'Slides' AS kind
    FROM office_slide_decks WHERE id = ?`);
  const read = db.prepare('SELECT id, revision, draft, history, slug FROM office_slide_decks WHERE id = ?');
  const aliases = db.prepare('SELECT slug FROM office_slide_deck_aliases WHERE deck_id = ?');
  const remove = db.prepare('DELETE FROM office_slide_decks WHERE id = ?');
  trash.register('deck', deckTrashCollection(db, changed));
  return (id: string, actor: TrashActor, verify: () => void) => trash.move('deck', [id], actor, verify);
}
