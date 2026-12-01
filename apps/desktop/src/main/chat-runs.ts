import type { DatabaseSync } from 'node:sqlite';
import type { ChatMessage } from '@jini-ai/chat';
import type { EventLog, RunAgentPayload, RunEndPayload, RunErrorPayload, RunProtocolEvent } from '@jini-ai/protocol';
import { terminalReplyText } from './run-activity.ts';
import { createChatRunProjection, type Reply } from './chat-run-projection.ts';

type Status = NonNullable<RunEndPayload['status']>;
type RunLink = { runId: string; conversationId: string; messageId: string; agentId: string };
type Persist = (input: { conversationId: string; message: ChatMessage }) => unknown | Promise<unknown>;
type SetSession = (input: { conversationId: string; agentId: string; sessionId: string }) => Promise<void>;

export function sessionFromEvent({ event }: { event: RunProtocolEvent }): string | undefined {
  if (event.kind === 'agent' && event.payload.type === 'status') return event.payload.sessionId;
  if (event.kind === 'end') return event.payload.sessionRef;
}

function recoveredRun({ entries, agentId }: { entries: Extract<Awaited<ReturnType<EventLog['replay']>>, { kind: 'ok' }>['entries']; agentId: string }) {
  const projection = createChatRunProjection({ agentId, requestId: '' });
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

export function createChatRunStore({ db, saveMessage, setSessionId }: { db: DatabaseSync; saveMessage: Persist; setSessionId: SetSession }) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_chat_runs (
    runId TEXT PRIMARY KEY, conversationId TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    messageId TEXT NOT NULL, agentId TEXT NOT NULL, saved INTEGER NOT NULL DEFAULT 0
  ) STRICT`);
  const pending = db.prepare('SELECT runId, conversationId, messageId, agentId FROM desktop_chat_runs WHERE saved = 0 ORDER BY rowid');
  const insert = db.prepare('INSERT INTO desktop_chat_runs (runId, conversationId, messageId, agentId) VALUES (?, ?, ?, ?)');
  const saved = db.prepare('UPDATE desktop_chat_runs SET saved = 1 WHERE runId = ?');
  const writes = new Set<Promise<unknown>>();
  let preparing: { requestId: string; id?: string } | undefined;
  const finish = async ({ link, reply }: { link: RunLink; reply: Reply }) => {
    const { conversationId, agentId, runId, messageId } = link;
    const { content, events, status } = reply;
    await saveMessage({ conversationId, message: { id: messageId, role: 'assistant', content, agentId,
      runId, runStatus: status, ...(events.length ? { events } : {}) } });
    saved.run(runId);
  };
  const track = (work: Promise<unknown>) => {
    writes.add(work);
    void work.then(() => writes.delete(work), () => writes.delete(work));
    return work;
  };
  return {
    protect: (input: { requestId: string; id?: string }) => { preparing = input; },
    unprotect: ({ requestId }: { requestId: string }) => { if (preparing?.requestId === requestId) preparing = undefined; },
    protectedChat: () => preparing?.id,
    start: ({ runId, conversationId, messageId, agentId }: RunLink) => { insert.run(runId, conversationId, messageId, agentId); },
    reportSession: ({ conversationId, agentId, sessionId }: Parameters<SetSession>[0]) =>
      track(setSessionId({ conversationId, agentId, sessionId })),
    finish: (input: Parameters<typeof finish>[0]) => track(finish(input)),
    recover: async ({ eventLog }: { eventLog: EventLog }) => {
      for (const link of pending.all() as RunLink[]) {
        const result = await eventLog.replay({ runId: link.runId, afterCursor: null });
        const reply = recoveredRun({ agentId: link.agentId, entries: result.kind === 'ok' ? result.entries : [] });
        if (reply.sessionId) await setSessionId({ ...link, sessionId: reply.sessionId });
        await finish({ link, reply });
      }
    },
    drain: async () => { await Promise.allSettled(writes); },
  };
}
export type ChatRunStore = ReturnType<typeof createChatRunStore>;
