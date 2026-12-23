import { todoTypeId } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import { liveRecord, type TrashService } from '@difm/admin/adapters';
import { registerSnapshotTable, registerTrashTable } from '@difm/admin/adapters';

export function bindWorkspaceTrash({ db, trash, refresh }: {
  db: DatabaseSync; trash: TrashService; refresh: { notes: () => void; tasks: () => void; views: () => void };
}) {
  const incoming = db.prepare("DELETE FROM notes_links WHERE kind = 'note' AND target_id = ?");
  const unpin = db.prepare("UPDATE notes SET sticky = json_set(sticky, '$.pinned', json('false')) WHERE id = ? AND sticky IS NOT NULL");
  registerTrashTable(trash, 'note', db, 'notes', {
    title: 'title', kind: "CASE WHEN sticky IS NULL THEN 'Note' ELSE 'Sticky' END",
    changed: refresh.notes, remove: (id) => { unpin.run(id); }, beforePurge: (id) => { incoming.run(id); },
  });
  registerTrashTable(trash, 'document', db, 'desktop_library_documents', { title: 'title', kind: "'Document'", changed: refresh.notes });
  const undismiss = db.prepare("UPDATE action_items SET state = 'pending' WHERE id = ? AND state = 'dismissed'");
  registerTrashTable(trash, 'actionItem', db, 'action_items', {
    title: 'title', kind: "'Action item'", changed: refresh.notes, restore: (id) => { undismiss.run(id); },
  });
  const archived = db.prepare(`SELECT id FROM action_items WHERE state = 'dismissed' AND ${liveRecord('actionItem', 'action_items.id')}`);
  trash.move('actionItem', (archived.all() as { id: string }[]).map(({ id }) => id), { actor: 'system', turn: 'Legacy Trash migration' });

  registerTrashTable(trash, 'task', db, 'tasks', {
    title: 'title',
    kind: `CASE WHEN type_id = '${todoTypeId}' THEN 'To-do' ELSE 'Task' END`,
    changed: refresh.tasks,
  });
  bindViewTrash(db, trash, refresh.views);
}

function bindViewTrash(db: DatabaseSync, trash: TrashService, changed: () => void) {
  const duplicate = db.prepare(`SELECT 1 FROM editable_views active_view JOIN editable_views trashed_view
    ON trashed_view.id = ? AND active_view.id <> trashed_view.id AND active_view.saved = 1
    AND active_view.pinned = 1 AND trashed_view.pinned = 1
    AND lower(json_extract(active_view.draft, '$.spec.title')) = lower(json_extract(trashed_view.draft, '$.spec.title'))
    WHERE ${liveRecord('view', 'active_view.id')}`);
  const advance = db.prepare(`UPDATE editable_views SET revision = revision + 1,
    page_meta = json_set(page_meta, '$.trashed', json('false'), '$.publishedRevision', revision + 1) WHERE id = ?`);
  const advanceRevision = (id: string) => { advance.run(id); };
  registerTrashTable(trash, 'view', db, 'editable_views', {
    title: "json_extract(draft, '$.spec.title')", kind: "CASE WHEN pinned = 1 THEN 'Custom page' ELSE 'View' END",
    slug: "CASE WHEN pinned = 1 THEN 'view-' || id ELSE NULL END",
    changed, remove: advanceRevision,
    restore: (id) => {
      if (duplicate.get(id)) throw new Error('A live custom page already has this name. Rename or unpin it, then restore this item.');
      advanceRevision(id);
    },
  });
  const legacy = db.prepare(`SELECT id FROM editable_views WHERE json_extract(page_meta, '$.trashed') = 1
    AND ${liveRecord('view', 'editable_views.id')}`);
  trash.move('view', (legacy.all() as { id: string }[]).map(({ id }) => id), { actor: 'system', turn: 'Legacy Trash migration' });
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
