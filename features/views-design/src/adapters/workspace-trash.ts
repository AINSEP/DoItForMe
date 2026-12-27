import type { DatabaseSync } from 'node:sqlite';
import type { TrashTableRegistrar } from '@difm/contracts';

export function registerViewsTrash({ db, register, liveView, importLegacy, changed }: {
  db: DatabaseSync; register: TrashTableRegistrar; liveView: (column: string) => string;
  importLegacy: (ids: string[]) => void; changed: () => void;
}) {
  const duplicate = db.prepare(`SELECT 1 FROM editable_views active_view JOIN editable_views trashed_view
    ON trashed_view.id = ? AND active_view.id <> trashed_view.id AND active_view.saved = 1
    AND active_view.pinned = 1 AND trashed_view.pinned = 1
    AND lower(json_extract(active_view.draft, '$.spec.title')) = lower(json_extract(trashed_view.draft, '$.spec.title'))
    WHERE ${liveView('active_view.id')}`);
  const advance = db.prepare(`UPDATE editable_views SET revision = revision + 1,
    page_meta = json_set(page_meta, '$.trashed', json('false'), '$.publishedRevision', revision + 1) WHERE id = ?`);
  const advanceRevision = (id: string) => { advance.run(id); };
  register('view', 'editable_views', {
    title: "json_extract(draft, '$.spec.title')", kind: "CASE WHEN pinned = 1 THEN 'Custom page' ELSE 'View' END",
    slug: "CASE WHEN pinned = 1 THEN 'view-' || id ELSE NULL END",
    changed, remove: advanceRevision,
    restore: (id) => {
      if (duplicate.get(id)) throw new Error('A live custom page already has this name. Rename or unpin it, then restore this item.');
      advanceRevision(id);
    },
  });
  const legacy = db.prepare(`SELECT id FROM editable_views WHERE json_extract(page_meta, '$.trashed') = 1
    AND ${liveView('editable_views.id')}`);
  importLegacy((legacy.all() as { id: string }[]).map(({ id }) => id));
}
