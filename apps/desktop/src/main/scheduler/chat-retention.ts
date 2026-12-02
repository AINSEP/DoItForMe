import type { ChatRetentionPort, RetainedChat } from '@difm/scheduler';
import type { DatabaseSync } from 'node:sqlite';
import { chatOwner } from '../chat-migration.ts';
import { liveRecord, type TrashService } from '../trash/service.ts';

export function bindChatRetention({ db, protectedChat, trash, runId }: {
  db: DatabaseSync; protectedChat: () => string | undefined; trash: TrashService; runId: string;
}): ChatRetentionPort {
  db.exec('CREATE INDEX IF NOT EXISTS scheduler_chat_run_lookup ON desktop_chat_runs(conversationId, saved)');
  const size = db.prepare(`SELECT COALESCE(SUM(
    length(CAST(m.content AS BLOB)) + COALESCE(length(CAST(m.events_json AS BLOB)), 0) +
    COALESCE(length(CAST(m.attachments_json AS BLOB)), 0)
  ), 0) AS bytes FROM ai_chat_messages m JOIN ai_chats c ON c.id = m.conversation_id
    WHERE c.scope_id = ? AND c.owner_kind = ? AND c.owner_id = ? AND ${liveRecord('chat', 'c.id')}`);
  const oldest = db.prepare(`SELECT c.id, c.title FROM ai_chats c
    WHERE c.scope_id = ? AND c.owner_kind = ? AND c.owner_id = ? AND c.pinned_at IS NULL
    AND ${liveRecord('chat', 'c.id')} AND c.id IS NOT ? AND NOT EXISTS (
      SELECT 1 FROM desktop_chat_runs r WHERE r.conversationId = c.id AND r.saved = 0
    ) AND NOT EXISTS (
      SELECT 1 FROM ai_chat_messages m WHERE m.conversation_id = c.id AND m.run_status IN ('queued', 'running')
    ) ORDER BY c.updated_at, c.id LIMIT 1`);
  const { scopeId, ownerKind, ownerId } = chatOwner;
  return {
    occupiedBytes: () => Number(size.get(scopeId, ownerKind, ownerId)?.['bytes']),
    removeOldest: ({ beforeRemove }) => {
      const chat = oldest.get(scopeId, ownerKind, ownerId, protectedChat() ?? null) as RetainedChat | undefined;
      if (!chat) return;
      beforeRemove(chat);
      trash.move('chat', [chat.id], { actor: 'system', turn: runId });
      return chat;
    },
  };
}
