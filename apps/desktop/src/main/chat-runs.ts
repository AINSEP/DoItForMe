import type { UIResource } from '@jini-ai/protocol/mcp-ui';
import type { DatabaseSync } from 'node:sqlite';
import type { ChatMessage } from '@jini-ai/chat';
import type { EventLog, RunAgentPayload, RunEndPayload, RunErrorPayload, RunProtocolEvent } from '@jini-ai/protocol';
import { chatOwner } from './chat-migration.ts';
import { terminalReplyText } from './run-activity.ts';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';

type Status = NonNullable<RunEndPayload['status']>;
export type RunLink = { runId: string; conversationId: string; messageId: string; agentId: string; pendingId?: string };
type Persist = (input: { conversationId: string; message: ChatMessage }) => unknown | Promise<unknown>;
type SetSession = (input: { conversationId: string; agentId: string; sessionId: string }) => Promise<void>;

export function sessionFromEvent({ event }: { event: RunProtocolEvent }): string | undefined {
  if (event.kind === 'agent' && event.payload.type === 'status') return event.payload.sessionId;
  if (event.kind === 'end') return event.payload.sessionRef;
}

export function recoveredRun({ entries, agentId }: { entries: Extract<Awaited<ReturnType<EventLog['replay']>>, { kind: 'ok' }>['entries']; agentId: string }) {
  const projection = createChatRunProjection({ agentId });
  let status: Status | undefined;
  let sessionId: string | undefined;
  for (const { event, data } of entries) {
    if (event === 'agent') {
      const payload = data as RunAgentPayload;
      projection.accept({ kind: 'agent', payload });
      if (payload.type === 'status') sessionId = payload.sessionId ?? sessionId;
    }
    if (event === 'error') projection.accept({ kind: 'error', payload: data as RunErrorPayload });
    if (event === 'end') {
      const payload = data as RunEndPayload;
      const text = terminalReplyText(payload);
      if (text) projection.accept({ kind: 'agent', payload: { type: 'text_delta', delta: text } });
      status = payload.status ?? 'failed';
      sessionId = payload.sessionRef ?? sessionId;
    }
  }
  return { ...projection.finish({ status }), sessionId };
}

function bindRunRecovery({ db, finish, setSessionId, markSaved }: {
  db: DatabaseSync; finish: (input: { link: RunLink; reply: Reply }) => Promise<void>;
  setSessionId: SetSession; markSaved: (id: string) => void;
}) {
  const pending = db.prepare('SELECT runId, conversationId, messageId, agentId FROM desktop_chat_runs WHERE saved = 0 ORDER BY rowid');
  const terminal = db.prepare(`SELECT 1 FROM ai_chat_messages WHERE id = ? AND conversation_id = ? AND run_id = ?
    AND run_status IN ('succeeded', 'failed', 'canceled')`);
  const interruptLegacy = db.prepare(`UPDATE ai_chat_messages SET run_status = 'failed', ended_at = ?,
    content = trim(content || char(10) || char(10) || 'This reply was interrupted when Do It For Me closed.', char(10))
    WHERE role = 'assistant' AND run_status IN ('queued', 'running', 'starting') AND conversation_id IN (
      SELECT id FROM ai_chats WHERE scope_id = ? AND owner_kind = ? AND owner_id = ?
    )`);
  return async ({ eventLog }: { eventLog: EventLog }) => {
    for (const link of pending.all() as RunLink[]) {
      if (terminal.get(link.messageId, link.conversationId, link.runId)) {
        markSaved(link.runId);
        continue;
      }
      const result = await eventLog.replay({ runId: link.runId, afterCursor: null });
      const reply = recoveredRun({ agentId: link.agentId, entries: result.kind === 'ok' ? result.entries : [] });
      await finish({ link, reply });
      if (reply.sessionId) await setSessionId({ ...link, sessionId: reply.sessionId })
        .catch(() => console.warn('[difm] Could not recover the CLI session reference.'));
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

export function createChatRunStore({ db, saveMessage, setSessionId }: { db: DatabaseSync; saveMessage: Persist; setSessionId: SetSession }) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_chat_runs (
    runId TEXT PRIMARY KEY, conversationId TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    messageId TEXT NOT NULL, agentId TEXT NOT NULL, saved INTEGER NOT NULL DEFAULT 0
  ) STRICT`);
  const outcomes = bindApprovalOutcomes(db);
  const insert = db.prepare('INSERT INTO desktop_chat_runs (runId, conversationId, messageId, agentId) VALUES (?, ?, ?, ?)');
  const bind = db.prepare('UPDATE desktop_chat_runs SET runId = ? WHERE runId = ? AND saved = 0');
  const selectLink = db.prepare('SELECT conversationId, messageId FROM desktop_chat_runs WHERE runId = ?');
  const saved = db.prepare('UPDATE desktop_chat_runs SET saved = 1 WHERE runId = ?');
  const writes = new Set<Promise<unknown>>();
  let preparing: { requestId: string; id?: string } | undefined;
  const finish = async ({ link, reply }: { link: RunLink; reply: Reply }) => {
    const { conversationId, agentId, runId, messageId } = link;
    const { content, status } = reply;
    const events = [...reply.events, ...outcomes.read(conversationId, messageId)];
    await saveMessage({ conversationId, message: { id: messageId, role: 'assistant', content, agentId,
      runId, runStatus: status, ...(events.length ? { events } : {}) } });
    outcomes.clear(conversationId, messageId);
    saved.run(runId);
    if (link.pendingId) saved.run(link.pendingId);
  };
  const track = (work: Promise<unknown>) => {
    writes.add(work);
    void work.then(() => writes.delete(work), () => writes.delete(work));
    return work;
  };
  return {
    recordApproval: outcomes.record,
    link: (runId: string) => selectLink.get(runId) as Pick<RunLink, 'conversationId' | 'messageId'> | undefined,
    protect: (input: { requestId: string; id?: string }) => { preparing = input; },
    unprotect: ({ requestId }: { requestId: string }) => { if (preparing?.requestId === requestId) preparing = undefined; },
    protectedChat: () => preparing?.id,
    start: ({ runId, conversationId, messageId, agentId }: RunLink) => { insert.run(runId, conversationId, messageId, agentId); },
    bind: ({ pendingId, runId }: { pendingId: string; runId: string }) => { bind.run(runId, pendingId); },
    reportSession: ({ conversationId, agentId, sessionId }: Parameters<SetSession>[0]) =>
      track(setSessionId({ conversationId, agentId, sessionId })),
    finish: (input: Parameters<typeof finish>[0]) => track(finish(input)),
    recover: bindRunRecovery({ db, finish, setSessionId, markSaved: (id) => { saved.run(id); } }),
    drain: async () => { await Promise.allSettled(writes); },
  };
}
export type ChatRunStore = ReturnType<typeof createChatRunStore>;
