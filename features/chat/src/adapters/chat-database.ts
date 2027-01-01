import { chatTitle } from '../core/chat-title.js';
import { setImmediate as yieldToHost } from 'node:timers/promises';
import type { ChatFailureReporter, ChatSurfaceUpgrade } from '@difm/contracts';
import type { StorageKernel, SqliteClient } from '@jini-ai/core/contracts/storage';
import type { ChatSqliteTransaction } from './sqlite-port.js';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { redactData, redactSecrets, redactUserText } from '@difm/contracts';
import type { ChatMessage } from '@jini-ai/chat';
import { createSqliteChatStore, ensureChatHistoryTables, type ChatDatabase } from '@jini-ai/chat/store/sqlite';
import type { ToolGapEntry } from '@jini-ai/core/contracts/site/daemon-tool-audit';
import type { ConversationStorePort } from '@jini-ai/daemon/host';
import { createSqliteAgentSessionStore, type AgentSessionDatabase } from '@jini-ai/daemon/store/agent-sessions/sqlite';
import { createKernelSqliteEventLog, type SqliteEventLogDatabase } from '@jini-ai/daemon/store/event-log/sqlite';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { createSystemClock } from '@jini-ai/platform/system';
import { chatOwner, migrateLegacyChats } from './chat-migration.ts';
import { bindChatSurfaceUpgrades } from './surface-upgrades.ts';
import { bindChatSearch } from './chat-search.ts';
import { bindChatUsage, migrateChatUsage } from './chat-usage-store.ts';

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
  return message.role === 'user' ? chatTitle(message.content) : undefined;
}

function publicGap(entry: ToolGapEntry, isBrowserTool: (name: string) => boolean) {
  const browser = isBrowserTool(entry.toolUsed);
  return redactData({ ...entry, ...(browser ? { type: 'tool_gap' as const } : {}),
    summary: browser ? 'Browser UI tool used' : 'Native tool used', gapLine: null });
}

function gapStore({ db, isBrowserTool }: { db: DatabaseSync; isBrowserTool: (name: string) => boolean }): Pick<ConversationStorePort<ChatMessage>, 'appendToolGap' | 'listToolGaps'> {
  const insert = db.prepare('INSERT OR REPLACE INTO desktop_tool_gaps (id, payload) VALUES (?, ?)');
  const list = db.prepare('SELECT payload FROM desktop_tool_gaps ORDER BY rowid DESC LIMIT ?');
  const prune = db.prepare('DELETE FROM desktop_tool_gaps WHERE rowid NOT IN (SELECT rowid FROM desktop_tool_gaps ORDER BY rowid DESC LIMIT 1000)');
  return {
    appendToolGap: ({ entry }) => {
      const safe = publicGap(entry, isBrowserTool);
      insert.run(safe.id, JSON.stringify(safe));
      prune.run();
    },
    listToolGaps: (_, { limit = 100 } = {}) => (list.all(Math.max(1, Math.min(200, Math.trunc(limit)))) as { payload: string }[])
      .map(({ payload }) => publicGap(JSON.parse(payload) as ToolGapEntry, isBrowserTool)),
  };
}

// History card upgrades and credential scrubbing are per message, so a long
// conversation does not have to occupy the main loop for the whole transform.
async function prepareHistory({ messages, definitions }: { messages: ChatMessage[]; definitions: readonly ChatSurfaceUpgrade[] }) {
  const safe: ChatMessage[] = [];
  const upgrade = bindChatSurfaceUpgrades(definitions);
  let start = performance.now();
  for (const message of messages) {
    if (performance.now() - start >= 8) {
      await yieldToHost();
      start = performance.now();
    }
    safe.push(redactData(upgrade(message)));
  }
  return safe;
}

// Skill status needs a reply identity, without loading the transcript or its tool events.
function bindCompletedReply(db: DatabaseSync, liveChat: string) {
  const reply = db.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM ai_chat_messages u
        WHERE u.conversation_id = m.conversation_id AND u.position < m.position AND u.role = 'user')
      THEN m.run_id END AS runId FROM ai_chat_messages m
    JOIN ai_chats ON ai_chats.id = m.conversation_id
    WHERE ai_chats.id = ? AND ai_chats.scope_id = ? AND ai_chats.owner_kind = ? AND ai_chats.owner_id = ?
      AND ${liveChat} AND m.role = 'assistant' AND m.run_status = 'succeeded' AND (m.run_id = ? OR m.id = ?)
    ORDER BY m.position LIMIT 1`);
  return ({ conversationId, runId, replyId }: { conversationId: string; runId: string; replyId?: string }) => {
    const match = reply.get(conversationId, chatOwner.scopeId, chatOwner.ownerKind, chatOwner.ownerId, runId, replyId ?? null);
    return typeof match?.runId === 'string' && match.runId ? match.runId : null;
  };
}

type DesktopConversations = ConversationStorePort<ChatMessage> & {
  ensure: (input: { id: string }) => Promise<unknown>;
  completedReplyRun: ReturnType<typeof bindCompletedReply>;
  fork: (input: { conversationId: string; messageId: string }) => Promise<{ id: string } | null>;
};

function bindFork({ store, kernel, newId }: {
  store: ReturnType<typeof createSqliteChatStore>;
  kernel: Pick<StorageKernel<unknown>, 'transaction'>;
  newId: () => string;
}): DesktopConversations['fork'] {
  return ({ conversationId, messageId }) => kernel.transaction(async () => {
    const messages = await store.messages({ conversationId }, { includeEvents: false });
    const index = messages.findIndex(({ id }) => id === messageId);
    const reply = messages[index];
    if (!reply || ['queued', 'running'].includes(reply.runStatus ?? '')) return null;
    const source = await store.get({ id: conversationId });
    if (!source) return null;
    const { id } = await store.create({ id: newId(), title: source.title ?? undefined });
    for (const { role, content, agentId, agentName, createdAt, attachments, folders } of messages.slice(0, index + 1)) {
      // New IDs keep the copied transcript independent of the original live runs.
      const row = await store.appendMessage({ conversationId: id,
        message: { id: newId(), role, content, agentId, agentName, createdAt, attachments, folders } });
      if (!row) throw new Error('Could not save the split conversation.');
    }
    return { id };
  });
}

function bindConversations({ db, store, kernel, migrationError, upgrades, liveChat, isBrowserTool, recordUsage }: {
  db: DatabaseSync; store: ReturnType<typeof createSqliteChatStore>; kernel: Pick<StorageKernel<unknown>, 'transaction'>; migrationError: unknown; upgrades: () => readonly ChatSurfaceUpgrade[]; liveChat: string; isBrowserTool: (name: string) => boolean;
  recordUsage: (conversationId: string, message: ChatMessage) => Promise<void>;
}, { newId = randomUUID } = {}): DesktopConversations {
  const requireHistory = () => { if (migrationError) throw migrationError; };
  const visible = db.prepare(`SELECT 1 FROM ai_chats WHERE id = ? AND ${liveChat}`);
  const trashed = db.prepare("SELECT 1 FROM trash_items WHERE collection = 'chat' AND record_id = ?");
  const requireVisible = (id: string) => {
    if (!visible.get(id)) throw new Error('This conversation is unavailable.');
  };
  const completedReplyRun = bindCompletedReply(db, liveChat);
  const fork = bindFork({ store, kernel, newId });
  return {
    completedReplyRun: (input) => { requireHistory(); requireVisible(input.conversationId); return completedReplyRun(input); },
    fork: (input) => { requireHistory(); requireVisible(input.conversationId); return fork(input); },
    ...gapStore({ db, isBrowserTool }),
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
      return prepareHistory({ messages, definitions: upgrades() });
    },
    rename: async (input) => { requireHistory(); requireVisible(input.id); await store.rename({ ...input, title: redactSecrets({ input: input.title }) }); },
    remove: (input) => { requireHistory(); return store.delete(input); },
    saveMessage: async ({ conversationId, message: rawMessage }) => {
      requireHistory();
      requireVisible(conversationId);
      const message = redactData(rawMessage);
      const row = await store.appendMessage({ conversationId, message });
      if (!row) throw new Error('This conversation is unavailable.');
      await recordUsage(conversationId, message);
      const title = titleFrom({ message });
      if (title && (await store.get({ id: conversationId }))?.title === null) {
        await store.rename({ id: conversationId, title }, { source: 'generated' });
      }
    },
  };
}

function bindUsageRecorder(usage: () => Promise<ReturnType<typeof bindChatUsage>>, report?: ChatFailureReporter) {
  return async (conversationId: string, message: ChatMessage) => {
    if (message.role !== 'assistant' || !message.runId || !['succeeded', 'failed', 'canceled'].includes(message.runStatus ?? '')) return;
    try {
      (await usage()).record({ runId: message.runId, conversationId, engine: message.agentId ?? null });
    } catch (error) { report?.({ operation: 'chat.usage.record', error }); }
  };
}

export function openChatDatabase({ userData, db, client, upgrades, liveChat, isBrowserTool, initializeTrash, sqliteTransaction, report }: {
  userData: string; db: DatabaseSync; client: SqliteClient; upgrades: () => readonly ChatSurfaceUpgrade[];
  liveChat: string; isBrowserTool: (name: string) => boolean; initializeTrash: (db: DatabaseSync) => void;
  sqliteTransaction: ChatSqliteTransaction; report?: ChatFailureReporter;
}) {
  const clock = createSystemClock();
  try {
    ensureChatHistoryTables({ db: client });
    db.exec(schema);
    initializeTrash(db);
    let migrationError: unknown;
    try { migrateLegacyChats({ db, userData, sqliteTransaction }); } catch (error) { report?.({ operation: 'chat.migrate', error }); migrationError = error; }
    const kernel = sqliteKernel<ChatDatabase & AgentSessionDatabase & SqliteEventLogDatabase>({ source: client });
    const store = createSqliteChatStore({ kernel, clock, scope: chatOwner }, { redactUserText });
    const sessions = createSqliteAgentSessionStore({ kernel, clock });
    const eventLog = createKernelSqliteEventLog({ kernel, clock });
    let usageReady: Promise<ReturnType<typeof bindChatUsage>> | undefined;
    const usage = () => usageReady ??= eventLog.then(async () => {
      await migrateChatUsage(client);
      return bindChatUsage({ db, liveChat, sqliteTransaction });
    });
    const recordUsage = bindUsageRecorder(usage, report);
    const conversations = bindConversations({ db, store, kernel, migrationError, upgrades, liveChat, isBrowserTool, recordUsage });
    return { db, conversations, sessions, eventLog, migrationError, search: bindChatSearch({ db, sqliteTransaction }),
      usage: async (input: { conversationId?: string }) => (await usage()).read(input),
      backfillUsage: async () => (await usage()).backfill(), pinning: { list: conversations.list, setPinned: async (input: { id: string; pinned: boolean }) => {
      if (db.prepare("SELECT 1 FROM trash_items WHERE collection = 'chat' AND record_id = ?").get(input.id)) return false;
      return store.setPinned(input);
    } } };
  } catch (error) {
    db.close();
    throw error;
  }
}
export type ChatDatabasePorts = ReturnType<typeof openChatDatabase>;
