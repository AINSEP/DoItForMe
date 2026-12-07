import type { DatabaseSync } from 'node:sqlite';
import { createDesignStore as designStore, createViewStore as viewStore, type ViewTrash } from '@difm/views-design/adapters';
import { initializeTrash, liveRecord, type TrashService } from '../../trash/service.ts';
import { registerTrashTable } from '../../trash/sql.ts';

function trashPort(db: DatabaseSync, trash: TrashService): ViewTrash {
  return {
    initialize: initializeTrash,
    live: liveRecord,
    move: trash.move,
    idFor: trash.idFor,
    restore: trash.restore,
    registerBoards: ({ changed, beforePurge }) => registerTrashTable(trash, 'designBoard', db, 'design_boards', {
      title: 'title', kind: "'Design board'", changed, beforePurge,
    }),
  };
}

export function createViewStore({ db, trash, ...ports }: Omit<Parameters<typeof viewStore>[0], 'trash'> & { trash: TrashService }) {
  return viewStore({ db, trash: trashPort(db, trash), ...ports });
}

export function createDesignStore({ db, trash, changed }: { db: DatabaseSync; trash?: TrashService; changed: () => void }) {
  return designStore({ db, trash: trash && trashPort(db, trash), changed });
}

export type { DesignStore, ViewStore } from '@difm/views-design/adapters';
