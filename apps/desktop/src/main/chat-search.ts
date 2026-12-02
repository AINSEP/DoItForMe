import type { DatabaseSync } from 'node:sqlite';
import { redactSecrets } from '../contracts/redaction.ts';
import { z } from 'zod';
import { chatMessageLink, chatSearchLimit, type ChatSearchHit } from '../contracts/chat-search.ts';
import { chatOwner } from './chat-migration.ts';
import { sqliteTransaction } from './sqlite-client.ts';

const indexSchema = `
  CREATE TABLE desktop_chat_search_ids (rowid INTEGER PRIMARY KEY, message_id TEXT NOT NULL UNIQUE) STRICT;
  CREATE VIEW desktop_chat_search_content AS
    SELECT s.rowid, m.content FROM desktop_chat_search_ids s JOIN ai_chat_messages m ON m.id = s.message_id;
  CREATE VIRTUAL TABLE desktop_chat_search_fts USING fts5(content, content='desktop_chat_search_content', tokenize='unicode61');
  INSERT INTO desktop_chat_search_ids (message_id) SELECT id FROM ai_chat_messages;
  INSERT INTO desktop_chat_search_fts (desktop_chat_search_fts) VALUES ('rebuild');
  CREATE TRIGGER desktop_chat_search_insert AFTER INSERT ON ai_chat_messages BEGIN
    INSERT INTO desktop_chat_search_ids (message_id) VALUES (new.id);
    INSERT INTO desktop_chat_search_fts (rowid, content)
      SELECT rowid, new.content FROM desktop_chat_search_ids WHERE message_id = new.id;
  END;
  CREATE TRIGGER desktop_chat_search_update AFTER UPDATE OF content ON ai_chat_messages WHEN old.content <> new.content BEGIN
    INSERT INTO desktop_chat_search_fts (desktop_chat_search_fts, rowid, content)
      SELECT 'delete', rowid, old.content FROM desktop_chat_search_ids WHERE message_id = old.id;
    INSERT INTO desktop_chat_search_fts (rowid, content)
      SELECT rowid, new.content FROM desktop_chat_search_ids WHERE message_id = new.id;
  END;
  CREATE TRIGGER desktop_chat_search_delete AFTER DELETE ON ai_chat_messages BEGIN
    INSERT INTO desktop_chat_search_fts (desktop_chat_search_fts, rowid, content)
      SELECT 'delete', rowid, old.content FROM desktop_chat_search_ids WHERE message_id = old.id;
    DELETE FROM desktop_chat_search_ids WHERE message_id = old.id;
  END;
`;

export const chatSearchInput = z.strictObject({
  query: z.string().trim().max(chatSearchLimit),
  conversationId: z.string().min(1).max(120).optional(),
});

export function bindChatSearch({ db }: { db: DatabaseSync }) {
  const migration = 'chat-search-v1';
  if (!db.prepare('SELECT 1 FROM desktop_chat_migrations WHERE id = ?').get(migration)) {
    sqliteTransaction({ db, work: () => {
      db.exec(indexSchema);
      db.prepare('INSERT INTO desktop_chat_migrations (id) VALUES (?)').run(migration);
    } });
  }
  const search = db.prepare(`
    SELECT c.id AS conversationId, m.id AS messageId, c.title, m.role, m.content AS messageContent,
      snippet(desktop_chat_search_fts, 0, '', '', ' … ', 24) AS snippet
    FROM desktop_chat_search_fts
    JOIN desktop_chat_search_ids s ON s.rowid = desktop_chat_search_fts.rowid
    JOIN ai_chat_messages m ON m.id = s.message_id
    JOIN ai_chats c ON c.id = m.conversation_id
    WHERE desktop_chat_search_fts MATCH ? AND c.scope_id = ? AND c.owner_kind = ? AND c.owner_id = ?
      AND (? IS NULL OR c.id = ?) AND (c.expires_at IS NULL OR c.expires_at > ?)
    ORDER BY bm25(desktop_chat_search_fts), m.created_at DESC, m.id LIMIT 20
  `);
  return ({ query, conversationId }: z.output<typeof chatSearchInput>): ChatSearchHit[] => {
    const words = query.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
    const match = [...new Set(words.map((word) => word.toLowerCase()))].slice(0, 12).map((word) => `"${word}"*`).join(' AND ');
    if (!match) return [];
    const { scopeId, ownerKind, ownerId } = chatOwner;
    const scope = conversationId ?? null;
    const rows = search.all(match, scopeId, ownerKind, ownerId, scope, scope, Date.now()) as (Omit<ChatSearchHit, 'href'> & { messageContent: string })[];
    return rows.map(({ messageContent, ...row }) => {
      const safeContent = redactSecrets({ input: messageContent });
      const snippet = safeContent === messageContent ? row.snippet : safeContent;
      return { ...row, title: row.title && redactSecrets({ input: row.title }), snippet: snippet.slice(0, 500), href: chatMessageLink(row) };
    });
  };
}
