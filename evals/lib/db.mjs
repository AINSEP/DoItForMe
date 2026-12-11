// Read-only access to the run's SQLite files (app.db, chats.db) for outcome checks.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function query({ dataDir, db = 'app', sql, params = [] }) {
  const file = path.join(dataDir, `${db}.db`);
  if (!existsSync(file)) return [];
  const handle = new DatabaseSync(file, { readOnly: true });
  try {
    handle.exec('PRAGMA busy_timeout = 3000');
    return handle.prepare(sql).all(...params).map((row) => ({ ...row }));
  } finally { handle.close(); }
}

/** Resolve the exact Office document to the chat reference an owner can paste in a message. */
export function officeDocumentReference({ dataDir, title }) {
  const docs = query({ dataDir, sql: "SELECT id FROM office_items WHERE kind = 'Document' AND title = ? AND trashed = 0 LIMIT 2", params: [title] });
  if (docs.length !== 1) throw new Error(`Expected exactly one active Office document named "${title}" to reference in chat.`);
  return 'DOC:' + docs[0].id;
}

/** Assistant replies written since `since` (ms), oldest first. */
export function repliesSince({ dataDir, since }) {
  return query({ dataDir, db: 'chats', sql: "SELECT content, agent_id, run_id, run_status, created_at FROM ai_chat_messages WHERE role = 'assistant' AND created_at >= ? ORDER BY created_at, position", params: [since] });
}

export function runIdsSince({ dataDir, since }) {
  return repliesSince({ dataDir, since }).map((r) => r.run_id).filter(Boolean);
}

export function hasSettledReply({ dataDir, since }) {
  return query({ dataDir, db: 'chats', sql: `
    SELECT 1 FROM ai_chat_messages AS reply
    JOIN ai_chat_messages AS prompt ON prompt.conversation_id = reply.conversation_id
      AND prompt.role = 'user' AND prompt.created_at >= ? AND prompt.position < reply.position
    LEFT JOIN desktop_chat_runs AS run ON run.runId = reply.run_id
    WHERE reply.role = 'assistant' AND reply.run_status IN ('succeeded', 'failed', 'canceled')
      AND (run.saved = 1 OR run.runId IS NULL)
    LIMIT 1
  `, params: [since] }).length > 0;
}

/** Verify the app's saved outcome event, keyed to the exact chat card and message. */
export function hasApprovalReceipt({ dataDir, cardId, conversationId, messageId, kind }) {
  const uri = 'ui://difm/approval/' + cardId;
  const outcome = kind === 'denied' ? 'Approval declined.' : 'Approval granted.';
  const [{ events_json } = {}] = query({ dataDir, db: 'chats',
    sql: 'SELECT events_json FROM ai_chat_messages WHERE id = ? AND conversation_id = ?', params: [messageId, conversationId] });
  const events = events_json ? JSON.parse(events_json) : [];
  return events.some(({ kind: eventKind, name, data }) => eventKind === 'ext' && name === 'mcp-ui' &&
    data?.resource?.uri === uri && data.resource.text?.includes('>' + outcome + '</p>'));
}
