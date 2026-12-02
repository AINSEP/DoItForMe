import { initializeTrash, liveRecord } from './trash/service.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { redactData, redactSecrets, redactUserText } from '../contracts/redaction.ts';
import type { ChatMessage } from '@jini-ai/chat';
import { createSqliteChatStore, ensureChatHistoryTables, type ChatDatabase } from '@jini-ai/chat/store/sqlite';
import type { ToolGapEntry } from '@jini-ai/core/contracts/site/daemon-tool-audit';
import type { ConversationStorePort } from '@jini-ai/daemon/host';
import { createSqliteAgentSessionStore, type AgentSessionDatabase } from '@jini-ai/daemon/store/agent-sessions/sqlite';
import { createKernelSqliteEventLog, type SqliteEventLogDatabase } from '@jini-ai/daemon/store/event-log/sqlite';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { createSystemClock } from '@jini-ai/platform/system';
import { openDesktopDatabase } from './desktop-database.ts';
import { chatOwner, migrateLegacyChats } from './chat-migration.ts';
import type { PluginPackages } from './plugins/packages.ts';
import { upgradeChatSurfaces } from './surface-upgrades.ts';
import { isBrowserTool } from './tool-activity.ts';
import { bindChatSearch } from './chat-search.ts';
import { sqliteClient } from './sqlite-client.ts';

const schema = `
  CREATE TABLE IF NOT EXISTS desktop_chat_migrations (id TEXT PRIMARY KEY) STRICT;
  CREATE TABLE IF NOT EXISTS desktop_tool_gaps (id TEXT UNIQUE NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS assistant_agent_sessions (
    conversation_id TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    agent_id TEXT NOT NULL, session_id TEXT NOT NULL, updated_at INTEGER NOT NULL,
    PRIMARY KEY (conversation_id, agent_id)
  ) STRICT;
`;

function titleFrom({ message }: { message: ChatMessage }) {
  return message.role === 'user' ? message.content.trim().split('\n', 1)[0]?.slice(0, 60) : undefined;
}

function publicGap(entry: ToolGapEntry) {
  const browser = isBrowserTool(entry.toolUsed);
  return redactData({ ...entry, ...(browser ? { type: 'tool_gap' as const } : {}),
    summary: browser ? 'Browser UI tool used' : 'Native tool used', gapLine: null });
}

function gapStore({ db }: { db: DatabaseSync }): Pick<ConversationStorePort<ChatMessage>, 'appendToolGap' | 'listToolGaps'> {
  const insert = db.prepare('INSERT OR REPLACE INTO desktop_tool_gaps (id, payload) VALUES (?, ?)');
  const list = db.prepare('SELECT payload FROM desktop_tool_gaps ORDER BY rowid DESC LIMIT ?');
  const prune = db.prepare('DELETE FROM desktop_tool_gaps WHERE rowid NOT IN (SELECT rowid FROM desktop_tool_gaps ORDER BY rowid DESC LIMIT 1000)');
  return {
    appendToolGap: ({ entry }) => {
      const safe = publicGap(entry);
      insert.run(safe.id, JSON.stringify(safe));
      prune.run();
    },
    listToolGaps: (_, { limit = 100 } = {}) => (list.all(Math.max(1, Math.min(200, Math.trunc(limit)))) as { payload: string }[])
      .map(({ payload }) => publicGap(JSON.parse(payload) as ToolGapEntry)),
  };
}

function bindConversations({ db, store, migrationError, packages }: {
  db: DatabaseSync; store: ReturnType<typeof createSqliteChatStore>; migrationError: unknown; packages?: PluginPackages;
}, { newId = randomUUID } = {}): ConversationStorePort<ChatMessage> & { ensure: (input: { id: string }) => Promise<unknown> } {
  const requireHistory = () => { if (migrationError) throw migrationError; };
  const visible = db.prepare(`SELECT 1 FROM ai_chats WHERE id = ? AND ${liveRecord('chat', 'ai_chats.id')}`);
  const trashed = db.prepare("SELECT 1 FROM trash_items WHERE collection = 'chat' AND record_id = ?");
  const requireVisible = (id: string) => {
    if (!visible.get(id)) throw new Error('This conversation is unavailable.');
  };
  return {
    ...gapStore({ db }),
    list: async () => { requireHistory(); return redactData((await store.list()).filter(({ id }) => visible.get(id))); },
    create: () => { requireHistory(); return store.create({ id: newId() }); },
    ensure: async ({ id }) => {
      requireHistory();
      if (trashed.get(id)) throw new Error('This conversation is in Trash.');
      return await store.get({ id }) ?? store.create({ id });
    },
    loadMessages: async (input) => {
      requireHistory();
      requireVisible(input.conversationId);
      const messages = await store.messages(input);
      const definitions = packages?.list().flatMap(({ bundled, contributions }) => bundled ? contributions?.surfaceUpgrades ?? [] : []) ?? [];
      return redactData(upgradeChatSurfaces({ messages, definitions }));
    },
    rename: async (input) => { requireHistory(); requireVisible(input.id); await store.rename({ ...input, title: redactSecrets({ input: input.title }) }); },
    remove: (input) => { requireHistory(); return store.delete(input); },
    saveMessage: async ({ conversationId, message: rawMessage }) => {
      requireHistory();
      requireVisible(conversationId);
      const message = redactData(rawMessage);
      const row = await store.appendMessage({ conversationId, message });
      if (!row) throw new Error('This conversation is unavailable.');
      const title = titleFrom({ message });
      if (title && (await store.get({ id: conversationId }))?.title === null) {
        await store.rename({ id: conversationId, title }, { source: 'generated' });
      }
    },
  };
}

export function createChatDatabase({ userData, packages }: { userData: string; packages?: PluginPackages }) {
  const { db, file } = openDesktopDatabase({ userData, name: 'chats.db' });
  const clock = createSystemClock();
  const client = sqliteClient({ db, file });
  try {
    ensureChatHistoryTables({ db: client });
    db.exec(schema);
    initializeTrash(db);
    let migrationError: unknown;
    try { migrateLegacyChats({ db, userData }); } catch (error) { migrationError = error; }
    const kernel = sqliteKernel<ChatDatabase & AgentSessionDatabase & SqliteEventLogDatabase>({ source: client });
    const store = createSqliteChatStore({ kernel, clock, scope: chatOwner }, { redactUserText });
    const conversations = bindConversations({ db, store, migrationError, packages });
    const sessions = createSqliteAgentSessionStore({ kernel, clock });
    const eventLog = createKernelSqliteEventLog({ kernel, clock });
    return { db, conversations, sessions, eventLog, migrationError, search: bindChatSearch({ db }), pinning: { list: conversations.list, setPinned: async (input: { id: string; pinned: boolean }) => {
      if (db.prepare("SELECT 1 FROM trash_items WHERE collection = 'chat' AND record_id = ?").get(input.id)) return false;
      return store.setPinned(input);
    } } };
  } catch (error) {
    db.close();
    throw error;
  }
}
export type ChatDatabasePorts = ReturnType<typeof createChatDatabase>;
