import type { TrashActor, TrashTableRegistrar } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import { liveRecord, registerSnapshotTable, registerTrashTable, type TrashService } from '@difm/admin/adapters';
import { registerNotesTrash } from '@difm/notes-office/adapters';
import { registerTasksTrash } from '@difm/tasks/adapters';
import { registerViewsTrash } from '@difm/views-design/adapters';

export function bindWorkspaceTrash({ db, trash, refresh }: {
  db: DatabaseSync; trash: TrashService; refresh: { notes: () => void; tasks: () => void; views: () => void };
}) {
  const register: TrashTableRegistrar = (collection, table, options) => registerTrashTable(trash, collection, db, table, options);
  const legacy: TrashActor = { actor: 'system', turn: 'Legacy Trash migration' };
  registerNotesTrash({ db, register, changed: refresh.notes });
  registerTasksTrash({ db, register, liveActionItems: liveRecord('actionItem', 'action_items.id'),
    importDismissed: (ids) => trash.move('actionItem', ids, legacy), actionsChanged: refresh.notes, tasksChanged: refresh.tasks });
  registerViewsTrash({ db, register, liveView: (column) => liveRecord('view', column),
    importLegacy: (ids) => trash.move('view', ids, legacy), changed: refresh.views });
}

/** A snapshot permits reusing the live store’s unique keys while a record is in Trash. */
export function bindMemoryTrash({ db, trash, changed, prepareRestore }: {
  db: DatabaseSync; trash: TrashService; changed: () => void; prepareRestore: (snapshot: string | null) => string;
}) {
  registerSnapshotTable(trash, 'memory', db, 'memory_entries', {
    columns: ['id', 'text', 'kind', 'state', 'pinned', 'source', 'source_run_id', 'created_at', 'used_at', 'conversation_id'],
    key: 'id', changed, prepareRestore,
    details: ({ text, kind }) => ({ title: String(text).slice(0, 160), kind: 'Memory ' + String(kind) }),
    conflict: 'A matching memory already exists. Edit or remove it before restoring this item.',
  });
}
