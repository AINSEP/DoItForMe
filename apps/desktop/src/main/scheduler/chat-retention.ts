import type { ChatRetentionPort, RetainedChat } from '@difm/scheduler';
import type { DatabaseSync } from 'node:sqlite';
import { chatOwner } from '../chat-migration.ts';
import { sqliteTransaction } from '../sqlite-client.ts';

export function bindChatRetention({ db, protectedChat }: {
  db: DatabaseSync; protectedChat: () => string | undefined;
}): ChatRetentionPort {
  db.exec('CREATE INDEX IF NOT EXISTS scheduler_chat_run_lookup ON desktop_chat_runs(conversationId, saved)');
  const size = db.prepare(`SELECT (page_count - freelist_count) * page_size AS bytes
    FROM pragma_page_count(), pragma_freelist_count(), pragma_page_size()`);
  const oldest = db.prepare(`SELECT c.id, c.title FROM ai_chats c
    WHERE c.scope_id = ? AND c.owner_kind = ? AND c.owner_id = ? AND c.pinned_at IS NULL
    AND c.id IS NOT ? AND NOT EXISTS (
      SELECT 1 FROM desktop_chat_runs r WHERE r.conversationId = c.id AND r.saved = 0
    ) AND NOT EXISTS (
      SELECT 1 FROM ai_chat_messages m WHERE m.conversation_id = c.id AND m.run_status IN ('queued', 'running')
    ) ORDER BY c.updated_at, c.id LIMIT 1`);
  const linkedRuns = `SELECT runId FROM desktop_chat_runs WHERE conversationId = ?
    UNION SELECT run_id FROM ai_chat_messages WHERE conversation_id = ? AND run_id IS NOT NULL`;
  const entries = db.prepare(`DELETE FROM jini_event_log_entries WHERE run_id IN (${linkedRuns})`);
  const runs = db.prepare(`DELETE FROM jini_event_log_runs WHERE run_id IN (${linkedRuns})`);
  const remove = db.prepare('DELETE FROM ai_chats WHERE id = ? AND pinned_at IS NULL');
  const { scopeId, ownerKind, ownerId } = chatOwner;
  return {
    occupiedBytes: () => Number(size.get()?.['bytes']),
    removeOldest: ({ beforeRemove }) => {
      let removed: RetainedChat | undefined;
      sqliteTransaction({ db, work: () => {
        const chat = oldest.get(scopeId, ownerKind, ownerId, protectedChat() ?? null) as RetainedChat | undefined;
        if (!chat) return;
        beforeRemove(chat);
        entries.run(chat.id, chat.id);
        runs.run(chat.id, chat.id);
        if (remove.run(chat.id).changes) removed = chat;
      } });
      return removed;
    },
  };
}
