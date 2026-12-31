import type { DatabaseSync } from 'node:sqlite';
import { deckTrashCollection } from '@difm/documents/adapters';
import type { TrashActor } from '@difm/contracts';
import type { TrashService } from './admin-storage.ts';

export function deckTrash(db: DatabaseSync, trash: TrashService, changed: () => void) {
  trash.register('deck', deckTrashCollection(db, changed));
  return (id: string, actor: TrashActor, verify: () => void) => trash.move('deck', [id], actor, verify);
}
