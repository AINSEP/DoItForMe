import type { DatabaseSync } from 'node:sqlite';
import type { TrashTableRegistrar } from '@difm/contracts';

export function registerNotesTrash({ db, register, changed }: { db: DatabaseSync; register: TrashTableRegistrar; changed: () => void }) {
  const incoming = db.prepare("DELETE FROM notes_links WHERE kind = 'note' AND target_id = ?");
  const unpin = db.prepare("UPDATE notes SET sticky = json_set(sticky, '$.pinned', json('false')) WHERE id = ? AND sticky IS NOT NULL");
  register('note', 'notes', {
    title: 'title', kind: "CASE WHEN sticky IS NULL THEN 'Note' ELSE 'Sticky' END",
    changed: changed, remove: (id) => { unpin.run(id); }, beforePurge: (id) => { incoming.run(id); },
  });
  register('document', 'desktop_library_documents', { title: 'title', kind: "'Document'", changed: changed });
}
