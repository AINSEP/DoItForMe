import type { DatabaseSync } from 'node:sqlite';
import { chatOwner } from '../../chat-migration.ts';
import { registerTrashTable } from '@difm/admin/adapters';
import type { TrashService } from '@difm/admin/adapters';

export function bindChatTrash({ db, trash, changed, protectedChat }: {
  db: DatabaseSync; trash: TrashService; changed: () => void; protectedChat: () => string | undefined;
}) {
  const active = db.prepare(`SELECT 1 FROM desktop_chat_runs WHERE conversationId = ? AND saved = 0
    UNION SELECT 1 FROM ai_chat_messages WHERE conversation_id = ? AND run_status IN ('queued','running')`);
  const linkedRuns = `SELECT runId FROM desktop_chat_runs WHERE conversationId = ?
    UNION SELECT run_id FROM ai_chat_messages WHERE conversation_id = ? AND run_id IS NOT NULL`;
  const assertIdle = (id: string) => {
    if (protectedChat() === id || active.get(id, id)) throw new Error('Wait for this chat run to finish before deleting the conversation.');
  };
  const { scopeId, ownerKind, ownerId } = chatOwner;
  registerTrashTable(trash, 'chat', db, 'ai_chats', {
    title: "COALESCE(title, 'New chat')", kind: "'Chat'", changed,
    where: `scope_id = '${scopeId}' AND owner_kind = '${ownerKind}' AND owner_id = '${ownerId}'`,
    remove: assertIdle,
    beforePurge: (id) => {
      assertIdle(id);
      db.prepare(`DELETE FROM jini_event_log_entries WHERE run_id IN (${linkedRuns})`).run(id, id);
      db.prepare(`DELETE FROM jini_event_log_runs WHERE run_id IN (${linkedRuns})`).run(id, id);
    },
  });
}
