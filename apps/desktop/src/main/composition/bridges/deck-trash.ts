import type { DatabaseSync } from 'node:sqlite';
import type { TrashActor } from '@difm/contracts';
import { registerSnapshotTable, type TrashService } from './admin-storage.ts';

// Snapshot the draft and undo history so all existing deck readers see only live presentations.
export function deckTrash(db: DatabaseSync, trash: TrashService, changed: () => void) {
  registerSnapshotTable(trash, 'deck', db, 'office_slide_decks', {
    columns: ['id', 'revision', 'draft', 'history', 'slug'], key: 'id', changed,
    details: ({ draft, slug }) => ({ title: JSON.parse(String(draft)).title, slug: String(slug), kind: 'Slides' }),
    conflict: 'Rename the deck using this address before restoring the original.',
  });
  return (id: string, actor: TrashActor, verify: () => void) => trash.move('deck', [id], actor, verify);
}
