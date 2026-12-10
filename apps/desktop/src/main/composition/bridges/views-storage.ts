import type { DatabaseSync } from 'node:sqlite';
import { createViewStore as viewStore, type ViewTrash } from '@difm/views-design/adapters';
import { initializeTrash, liveRecord, type TrashService } from './admin-storage.ts';

function trashPort(db: DatabaseSync, trash: TrashService): ViewTrash {
  return {
    initialize: initializeTrash,
    live: liveRecord,
    move: trash.move,
    idFor: trash.idFor,
    restore: trash.restore,
  };
}

export function createViewStore({ db, trash, ...ports }: Omit<Parameters<typeof viewStore>[0], 'trash'> & { trash: TrashService }) {
  return viewStore({ db, trash: trashPort(db, trash), ...ports });
}

export type { ViewStore } from '@difm/views-design/adapters';
