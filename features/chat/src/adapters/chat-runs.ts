import type { UIResource } from '@jini-ai/protocol/mcp-ui';
import type { DatabaseSync } from 'node:sqlite';
import type { ChatMessage } from '@jini-ai/chat';
import type { EventLog, RunAgentPayload, RunEndPayload, RunErrorPayload, RunProtocolEvent } from '@jini-ai/protocol';
import type { AgentSessionStore } from '@jini-ai/daemon/store/agent-sessions';
import { nativeSessionId, type ChatFailureReporter } from '@difm/contracts';
import { chatOwner } from './chat-migration.ts';
import { terminalReplyText } from '../core/run-events.js';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';

type Status = NonNullable<RunEndPayload['status']>;
export type RunLink = { runId: string; conversationId: string; messageId: string; agentId: string; pendingId?: string; sessionKey?: string };
type Persist = (input: { conversationId: string; message: ChatMessage }) => unknown | Promise<unknown>;
export type SettledRun = { runId: string; conversationId: string; messageId: string; agentId: string; status: string };
type SetSession = AgentSessionStore['setSessionId'];

export function sessionFromEvent({ event }: { event: RunProtocolEvent }) {
  if (event.kind === 'agent' && event.payload.type === 'status') return nativeSessionId(event.payload.sessionId);
  if (event.kind === 'end') return nativeSessionId(event.payload.sessionRef);
}

function projectRecoveredText(projection: ReturnType<typeof createChatRunProjection>, payload: RunEndPayload) {
  const text = terminalReplyText(payload);
  if (text) projection.accept({ kind: 'agent', payload: { type: 'text_delta', delta: text } });
}

export function recoveredRun({ entries, agentId }: { entries: Extract<Awaited<ReturnType<EventLog['replay']>>, { kind: 'ok' }>['entries']; agentId: string }) {
  const projection = createChatRunProjection({ agentId });
  let status: Status | undefined;
  let initializedSession: string | undefined;
  let terminalSession: string | undefined;
  for (const { event, data } of entries) {
    if (event === 'agent') {
      const payload = data as RunAgentPayload;
      projection.accept({ kind: 'agent', payload });
      if (payload.type === 'status') initializedSession = nativeSessionId(payload.sessionId) ?? initializedSession;
    }
    if (event === 'error') projection.accept({ kind: 'error', payload: data as RunErrorPayload });
    if (event === 'end') {
      const payload = data as RunEndPayload;
      projectRecoveredText(projection, payload);
      projection.noteEnd(payload);
      status = payload.status ?? 'failed';
      terminalSession = nativeSessionId(payload.sessionRef) ?? initializedSession;
    }
  }
  return { ...projection.finish({ status }), sessionId: terminalSession };
}

function bindRunRecovery({ db, finish, settle }: {
  db: DatabaseSync; finish: (input: { link: RunLink; reply: Reply; sessionId?: string }) => Promise<void>;
  settle: (link: RunLink, sessionId?: string) => Promise<void>;
}) {
  const pending = db.prepare('SELECT runId, conversationId, messageId, agentId, sessionKey FROM desktop_chat_runs WHERE saved = 0 ORDER BY rowid');
  const terminal = db.prepare(`SELECT 1 FROM ai_chat_messages WHERE id = ? AND conversation_id = ? AND run_id = ?
    AND run_status IN ('succeeded', 'failed', 'canceled')`);
  const interruptLegacy = db.prepare(`UPDATE ai_chat_messages SET run_status = 'failed', ended_at = ?,
    content = trim(content || char(10) || char(10) || 'This reply was interrupted when Do It For Me closed.', char(10))
    WHERE role = 'assistant' AND run_status IN ('queued', 'running', 'starting') AND conversation_id IN (
      SELECT id FROM ai_chats WHERE scope_id = ? AND owner_kind = ? AND owner_id = ?
    )`);
  return async ({ eventLog }: { eventLog: EventLog }) => {
    for (const link of pending.all() as RunLink[]) {
      const result = await eventLog.replay({ runId: link.runId, afterCursor: null });
      const reply = recoveredRun({ agentId: link.agentId, entries: result.kind === 'ok' ? result.entries : [] });
      if (terminal.get(link.messageId, link.conversationId, link.runId)) await settle(link, reply.sessionId);
      else await finish({ link, reply, sessionId: reply.sessionId });
    }
    interruptLegacy.run(Date.now(), chatOwner.scopeId, chatOwner.ownerKind, chatOwner.ownerId);
  };
}

function bindApprovalOutcomes(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_chat_approval_outcomes (
    cardId TEXT PRIMARY KEY, conversationId TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    messageId TEXT NOT NULL, resource TEXT NOT NULL
  ) STRICT`);
  const write = db.prepare(`INSERT INTO desktop_chat_approval_outcomes VALUES (?, ?, ?, ?)
    ON CONFLICT(cardId) DO UPDATE SET resource = excluded.resource`);
  const read = db.prepare('SELECT resource FROM desktop_chat_approval_outcomes WHERE conversationId = ? AND messageId = ? ORDER BY rowid');
  const clear = db.prepare('DELETE FROM desktop_chat_approval_outcomes WHERE conversationId = ? AND messageId = ?');
  return {
    record: ({ conversationId, messageId, cardId, resource }: { conversationId: string; messageId: string; cardId: string; resource: UIResource }) => {
      write.run(cardId, conversationId, messageId, JSON.stringify(resource));
    },
    read: (conversationId: string, messageId: string) => read.all(conversationId, messageId).map(({ resource }) => ({
      kind: 'ext' as const, name: 'mcp-ui', data: JSON.parse(String(resource)) as UIResource,
    })),
    clear: (conversationId: string, messageId: string) => { clear.run(conversationId, messageId); },
  };
}

function bindSessions({ db, setSessionId, getSessionId, report }: {
  db: DatabaseSync; setSessionId: SetSession; getSessionId?: AgentSessionStore['getSessionId']; report?: ChatFailureReporter;
}) {
  const latest = db.prepare('SELECT messageId, agentId, sessionKey, saved, sessionReady FROM desktop_chat_runs WHERE conversationId = ? ORDER BY rowid DESC LIMIT 1');
  const save = db.prepare('UPDATE desktop_chat_runs SET saved = 1, sessionReady = ? WHERE runId = ?');
  const abandon = (runId: string) => { save.run(0, runId); };
  return {
    read: async (input: { conversationId: string; agentId: string; sessionKey: string; previousReply?: string }) => {
      const row = latest.get(input.conversationId);
      if (row?.saved !== 1 || row.sessionReady !== 1 || row.sessionKey !== input.sessionKey ||
        row.messageId !== input.previousReply || row.agentId !== input.agentId) return;
      return nativeSessionId(await getSessionId?.(input));
    },
    settle: async (link: RunLink, sessionId?: string) => {
      let ready = 0;
      if (link.sessionKey && sessionId) {
        try { await setSessionId({ ...link, sessionId }); ready = 1; }
        catch (error) { report?.({ operation: 'chat.session.persist', error }); }
      }
      save.run(ready, link.runId);
      if (link.pendingId) abandon(link.pendingId);
    },
  };
}

function initializeRunStorage(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_chat_runs (
    runId TEXT PRIMARY KEY, conversationId TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    messageId TEXT NOT NULL, agentId TEXT NOT NULL, saved INTEGER NOT NULL DEFAULT 0,
    sessionKey TEXT, sessionReady INTEGER NOT NULL DEFAULT 0
  ) STRICT`);
  const columns = db.prepare('PRAGMA table_info(desktop_chat_runs)').all();
  if (!columns.some(({ name }) => name === 'sessionKey')) db.exec('ALTER TABLE desktop_chat_runs ADD COLUMN sessionKey TEXT');
  if (!columns.some(({ name }) => name === 'sessionReady')) db.exec('ALTER TABLE desktop_chat_runs ADD COLUMN sessionReady INTEGER NOT NULL DEFAULT 0');
  db.exec('CREATE INDEX IF NOT EXISTS desktop_chat_run_conversation ON desktop_chat_runs (conversationId)');
}

export function createChatRunStore({ db, saveMessage, ...sessionStore }: { db: DatabaseSync; saveMessage: Persist; setSessionId: SetSession; getSessionId?: AgentSessionStore['getSessionId']; report?: ChatFailureReporter }) {
  initializeRunStorage(db);
  const sessions = bindSessions({ db, ...sessionStore });
  const outcomes = bindApprovalOutcomes(db);
  const insert = db.prepare('INSERT INTO desktop_chat_runs (runId, conversationId, messageId, agentId, sessionKey) VALUES (?, ?, ?, ?, ?)');
  const bind = db.prepare('UPDATE desktop_chat_runs SET runId = ? WHERE runId = ? AND saved = 0');
  const selectLink = db.prepare('SELECT conversationId, messageId FROM desktop_chat_runs WHERE runId = ?');
  const writes = new Set<Promise<unknown>>();
  const preparing = new Map<string, string | undefined>();
  let settled: ((input: SettledRun) => void) | undefined;
  const finish = async ({ link, reply, sessionId }: { link: RunLink; reply: Reply; sessionId?: string }) => {
    const { conversationId, agentId, runId, messageId } = link;
    const { content, status } = reply;
    const events = [...reply.events, ...outcomes.read(conversationId, messageId)];
    await saveMessage({ conversationId, message: { id: messageId, role: 'assistant', content, agentId,
      runId, runStatus: status, ...(events.length ? { events } : {}) } });
    outcomes.clear(conversationId, messageId);
    await sessions.settle(link, sessionId);
  };
  const track = (work: Promise<unknown>) => {
    writes.add(work);
    void work.then(() => writes.delete(work), () => writes.delete(work));
    return work;
  };
  return {
    recordApproval: outcomes.record,
    link: (runId: string) => selectLink.get(runId) as Pick<RunLink, 'conversationId' | 'messageId'> | undefined,
    protect: ({ requestId, id }: { requestId: string; id?: string }) => { preparing.set(requestId, id); },
    unprotect: ({ requestId }: { requestId: string }) => { preparing.delete(requestId); },
    protectedChats: () => [...preparing.values()].flatMap((id) => id ? [id] : []),
    start: ({ runId, conversationId, messageId, agentId, sessionKey }: RunLink) => {
      insert.run(runId, conversationId, messageId, agentId, sessionKey ?? null);
    },
    bind: ({ pendingId, runId }: { pendingId: string; runId: string }) => { bind.run(runId, pendingId); },
    resume: sessions.read,
    abandon: (link: RunLink) => sessions.settle(link),
    // Called after a live turn is saved. Recovery of an old run never notifies, so a restart cannot trigger a review.
    onSettled: (listener: (input: SettledRun) => void) => { settled = listener; },
    finish: (input: Parameters<typeof finish>[0]) => track(finish(input).then(() => {
      const { runId, conversationId, messageId, agentId } = input.link;
      try { settled?.({ runId, conversationId, messageId, agentId, status: input.reply.status }); } catch (listenerFailure) { return listenerFailure; /* A listener must never fail a saved reply. */ }
    })),
    recover: bindRunRecovery({ db, finish, settle: sessions.settle }),
    drain: async () => { await Promise.allSettled(writes); },
  };
}
export type ChatRunStore = ReturnType<typeof createChatRunStore>;
