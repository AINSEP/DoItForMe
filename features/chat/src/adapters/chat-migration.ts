import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { redactData } from '@difm/contracts';
import { z } from 'zod';
import type { ChatSqliteTransaction } from './sqlite-port.js';

const message = z.object({
  id: z.string().min(1), role: z.enum(['assistant', 'user']), content: z.string(),
  agentId: z.string().optional(), agentName: z.string().optional(), events: z.array(z.unknown()).optional(),
  attachments: z.array(z.unknown()).optional(), runId: z.string().optional(), runStatus: z.string().optional(),
  createdAt: z.number().int().optional(), startedAt: z.number().int().optional(), endedAt: z.number().int().optional(),
});
const snapshot = z.object({
  conversations: z.array(z.object({
    id: z.string().min(1), title: z.string().nullable(), createdAt: z.number().int(), updatedAt: z.number().int(), messages: z.array(message),
  })),
  toolGaps: z.array(z.object({ id: z.string() }).passthrough()).optional(),
});

export const chatOwner = { scopeId: 'difm', ownerKind: 'user', ownerId: 'desktop-operator' } as const;

class ChatHistoryMigrationError extends Error {
  constructor(cause: unknown) {
    super('The existing chat history could not be read. Its original file was preserved.', { cause });
  }
}

function readLegacyChats({ userData }: { userData: string }) {
  try {
    return snapshot.parse(JSON.parse(readFileSync(path.join(userData, 'chats', 'conversations.json'), 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new ChatHistoryMigrationError(error);
  }
}

function insertLegacyChats({ db, legacy }: { db: DatabaseSync; legacy: z.infer<typeof snapshot> }) {
  const thread = db.prepare(`
    INSERT INTO ai_chats (id, scope_id, owner_kind, owner_id, title, title_source, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const message = db.prepare(`
    INSERT INTO ai_chat_messages (id, conversation_id, role, content, agent_id, agent_name, events_json, attachments_json,
      run_id, run_status, position, created_at, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of legacy.conversations) {
    thread.run(row.id, chatOwner.scopeId, chatOwner.ownerKind, chatOwner.ownerId, row.title,
      row.title === null ? 'fallback' : 'manual', row.createdAt, row.updatedAt);
    row.messages.forEach((entry, position) => {
      message.run(entry.id, row.id, entry.role, entry.content, entry.agentId ?? null, entry.agentName ?? null,
        entry.events ? JSON.stringify(entry.events) : null, entry.attachments ? JSON.stringify(entry.attachments) : null,
        entry.runId ?? null, entry.runStatus ?? null, position, entry.createdAt ?? row.createdAt, entry.startedAt ?? null, entry.endedAt ?? null);
    });
  }
  const gap = db.prepare('INSERT INTO desktop_tool_gaps (id, payload) VALUES (?, ?)');
  for (const entry of legacy.toolGaps ?? []) gap.run(entry.id, JSON.stringify(entry));
}

export function migrateLegacyChats({ db, userData, sqliteTransaction }: { db: DatabaseSync; userData: string; sqliteTransaction: ChatSqliteTransaction }) {
  const migration = 'conversations-json-v1';
  if (db.prepare('SELECT 1 FROM desktop_chat_migrations WHERE id = ?').get(migration)) return;
  const legacy = readLegacyChats({ userData });
  sqliteTransaction({ db, work: () => {
    if (legacy) insertLegacyChats({ db, legacy: redactData(legacy) });
    db.prepare('INSERT INTO desktop_chat_migrations (id) VALUES (?)').run(migration);
  } });
}
