import type { ChatRetentionPort, RetainedChat } from '@difm/scheduler';
import type { DatabaseSync } from 'node:sqlite';

export function bindChatRetention({ db, protectedChats, liveChat, owner, moveToTrash }: {
  db: DatabaseSync; protectedChats: () => string[]; liveChat: string;
  owner: { scopeId: string; ownerKind: string; ownerId: string };
  moveToTrash: (id: string) => void;
}): ChatRetentionPort {
  db.exec('CREATE INDEX IF NOT EXISTS scheduler_chat_run_lookup ON desktop_chat_runs(conversationId, saved)');
  const size = db.prepare(`SELECT COALESCE(SUM(
    length(CAST(m.content AS BLOB)) + COALESCE(length(CAST(m.events_json AS BLOB)), 0) +
    COALESCE(length(CAST(m.attachments_json AS BLOB)), 0)
  ), 0) AS bytes FROM ai_chat_messages m JOIN ai_chats c ON c.id = m.conversation_id
    WHERE c.scope_id = ? AND c.owner_kind = ? AND c.owner_id = ? AND ${liveChat}`);
  const oldest = db.prepare(`SELECT c.id, c.title FROM ai_chats c
    WHERE c.scope_id = ? AND c.owner_kind = ? AND c.owner_id = ? AND c.pinned_at IS NULL
    AND ${liveChat} AND c.id NOT IN (SELECT value FROM json_each(?)) AND NOT EXISTS (
      SELECT 1 FROM desktop_chat_runs r WHERE r.conversationId = c.id AND r.saved = 0
    ) AND NOT EXISTS (
      SELECT 1 FROM ai_chat_messages m WHERE m.conversation_id = c.id AND m.run_status IN ('queued', 'running')
    ) ORDER BY c.updated_at, c.id LIMIT 1`);
  const { scopeId, ownerKind, ownerId } = owner;
  return {
    occupiedBytes: () => Number(size.get(scopeId, ownerKind, ownerId)?.['bytes']),
    removeOldest: ({ beforeRemove }) => {
      const chat = oldest.get(scopeId, ownerKind, ownerId, JSON.stringify(protectedChats())) as RetainedChat | undefined;
      if (!chat) return;
      beforeRemove(chat);
      moveToTrash(chat.id);
      return chat;
    },
  };
}
