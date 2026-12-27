import { setImmediate as yieldToHost } from 'node:timers/promises';
import type { DatabaseSync } from 'node:sqlite';
import { redactSecrets } from '@difm/contracts';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import type { SqliteClient } from '@jini-ai/core/contracts/storage';
import { turnUsage } from '@jini-ai/chat';
import type { ChatSqliteTransaction } from './sqlite-port.ts';
import { dayMs, projectUsage, summarizeChatUsage, type ChatUsageTurn, type CostReading, type UsageRun } from './chat-usage.ts';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

function usageSteps() {
  const ddl = `
  CREATE TABLE IF NOT EXISTS desktop_chat_usage (
    run_id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    at INTEGER NOT NULL, engine TEXT NOT NULL, model TEXT,
    input_tokens REAL, output_tokens REAL, cached_tokens REAL, direct_cost_usd REAL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS desktop_chat_usage_period ON desktop_chat_usage(at, run_id);
  CREATE INDEX IF NOT EXISTS desktop_chat_usage_conversation ON desktop_chat_usage(conversation_id, at, run_id);
  CREATE TABLE IF NOT EXISTS desktop_chat_usage_session_charges (
    session_key TEXT NOT NULL, run_id TEXT NOT NULL REFERENCES desktop_chat_usage(run_id) ON DELETE CASCADE,
    at INTEGER NOT NULL, readings TEXT NOT NULL, cost_usd REAL, charged_usd REAL NOT NULL DEFAULT 0,
    PRIMARY KEY(session_key, run_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS desktop_chat_usage_session_order ON desktop_chat_usage_session_charges(session_key, at, run_id);
  CREATE INDEX IF NOT EXISTS desktop_chat_usage_session_run ON desktop_chat_usage_session_charges(run_id);
`;
  const checksum = '98d188bc27594321a7316a01f4aac64adfb0861938dfcb70d4e57ee01a905336';
  if (sourceChecksum({ text: ddl }) !== checksum) throw new Error('The chat usage migration changed after its checksum was pinned.');
  return [{ id: '0001_reply_usage', checksum, up: (kernel: Kernel) => executeDdl({ kernel, ddl }) }];
}

export function migrateChatUsage(client: SqliteClient) {
  return migrate({ kernel: sqliteKernel({ source: client }), ledgerTable: 'difm_chat_usage_migrations', steps: [...usageSteps()] },
    { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}

// A run is finished once the desktop saved it, or its reply (a messaging app's, say) left the running state.
const missingRuns = `
  WITH linked AS (
    SELECT runId, conversationId, agentId AS engine, 1 AS desktop FROM desktop_chat_runs WHERE saved = 1
    UNION ALL
    SELECT run_id, conversation_id, agent_id, 0 FROM ai_chat_messages
      WHERE role = 'assistant' AND run_id IS NOT NULL AND run_status IN ('succeeded', 'failed', 'canceled')
  )
  SELECT runId, COALESCE(MAX(CASE WHEN desktop = 1 THEN conversationId END), MAX(conversationId)) AS conversationId,
    COALESCE(MAX(CASE WHEN desktop = 1 THEN engine END), MAX(engine)) AS engine
  FROM linked WHERE NOT EXISTS (SELECT 1 FROM desktop_chat_usage WHERE run_id = linked.runId)
  GROUP BY runId
`;

// Both read one run through the log's (run_id, cursor) primary key.
const timeQuery = "SELECT MAX(recorded_at) AS at FROM jini_event_log_entries WHERE run_id = ? AND event = 'agent'";
const eventQuery = `
  SELECT data FROM jini_event_log_entries WHERE run_id = ? AND event = 'agent'
    AND CASE WHEN json_valid(data) THEN json_extract(data, '$.type') IN ('usage', 'status') ELSE 0 END
  ORDER BY cursor
`;

type Link = Omit<UsageRun, 'at'>;
type Charge = { runId: string; readings: string };
type Sessions = NonNullable<NonNullable<Parameters<typeof turnUsage>[1]>['sessions']>;

/** Turns in the order they ran. The shared `sessions` map lets a cumulative session cost be charged once. */
function bindSessionCharges(db: DatabaseSync) {
  const add = db.prepare(`INSERT INTO desktop_chat_usage_session_charges (session_key, run_id, at, readings) VALUES (?, ?, ?, ?)`);
  const preceding = db.prepare(`SELECT charged_usd AS chargedUsd FROM desktop_chat_usage_session_charges
    WHERE session_key = ? AND (at, run_id) < (?, ?) ORDER BY at DESC, run_id DESC LIMIT 1`);
  const affected = db.prepare(`SELECT run_id AS runId, readings FROM desktop_chat_usage_session_charges
    WHERE session_key = ? AND (at, run_id) >= (?, ?) ORDER BY at, run_id`);
  const update = db.prepare('UPDATE desktop_chat_usage_session_charges SET cost_usd = ?, charged_usd = ? WHERE session_key = ? AND run_id = ?');
  return (key: string, { runId, at }: UsageRun, readings: CostReading[]) => {
    const previous = preceding.get(key, at, runId) as { chargedUsd: number } | undefined;
    const session = JSON.stringify(['', key]);
    const sessions: Sessions = new Map([[session, { sessionId: key, chargedUsd: previous?.chargedUsd ?? 0 }]]);
    add.run(key, runId, at, JSON.stringify(readings));
    // Normally just the new reply. A late recovered reply can change the delta on later replies.
    for (const row of affected.all(key, at, runId) as Charge[]) {
      const cost = turnUsage({ events: JSON.parse(row.readings) as CostReading[] }, { sessions })?.costUsd;
      update.run(cost ?? null, sessions.get(session)?.chargedUsd ?? 0, key, row.runId);
    }
  };
}

function bindWriter(db: DatabaseSync, sqliteTransaction: ChatSqliteTransaction) {
  const exists = db.prepare('SELECT 1 FROM desktop_chat_usage WHERE run_id = ?');
  const insert = db.prepare(`INSERT INTO desktop_chat_usage
    (run_id, conversation_id, at, engine, model, input_tokens, output_tokens, cached_tokens, direct_cost_usd)
    SELECT ?, id, ?, ?, ?, ?, ?, ?, ? FROM ai_chats WHERE id = ? ON CONFLICT(run_id) DO NOTHING`);
  const sessionCharge = bindSessionCharges(db);
  return (run: UsageRun, data: { data: string }[]) => {
    if (exists.get(run.runId)) return;
    const { engine, model, tokens, costUsd, readings } = projectUsage(run, data.map(({ data }) => JSON.parse(data)));
    const { input = null, output = null, cached = null } = tokens ?? {};
    sqliteTransaction({ db, work: () => {
      const { changes } = insert.run(run.runId, run.at, engine, model ?? null, input, output, cached, costUsd ?? null, run.conversationId);
      if (!changes) return;
      for (const [key, values] of readings) sessionCharge(key, run, values);
    } });
  };
}

/** Oldest first. Gives the main process a turn between slices, so a long history never freezes the app. */
async function backfill(db: DatabaseSync, write: ReturnType<typeof bindWriter>) {
  const time = db.prepare(timeQuery);
  const events = db.prepare(eventQuery);
  const pending: UsageRun[] = [];
  let start = performance.now();
  for (const run of db.prepare(missingRuns).iterate() as Iterable<Link>) {
    const { at } = time.get(run.runId) as { at: number | null };
    if (at !== null) pending.push({ ...run, at });
    if (performance.now() - start >= 8) { await yieldToHost(); start = performance.now(); }
  }
  pending.sort((a, b) => a.at - b.at || (a.runId < b.runId ? -1 : Number(a.runId > b.runId)));
  for (const run of pending) {
    write(run, events.all(run.runId) as { data: string }[]);
    if (performance.now() - start >= 8) { await yieldToHost(); start = performance.now(); }
  }
}

const turnQuery = `WITH turns AS (
  SELECT u.run_id, u.conversation_id AS conversationId, u.at, u.engine, u.model,
    u.input_tokens AS input, u.output_tokens AS output, u.cached_tokens AS cached, u.direct_cost_usd AS direct,
    (SELECT SUM(cost_usd) FROM desktop_chat_usage_session_charges WHERE run_id = u.run_id) AS session
  FROM desktop_chat_usage u JOIN ai_chats c ON c.id = u.conversation_id
  WHERE %FILTER%
)
SELECT conversationId, at, engine, model, input, output, cached,
  CASE WHEN direct IS NULL AND session IS NULL THEN NULL ELSE COALESCE(direct, 0) + COALESCE(session, 0) END AS cost
FROM turns ORDER BY at, run_id`;

type TurnRow = Pick<ChatUsageTurn, 'conversationId' | 'engine' | 'at'> & {
  model: string | null; input: number | null; output: number; cached: number; cost: number | null;
};

function readTurn({ model, input, output, cached, cost, ...run }: TurnRow): ChatUsageTurn {
  return { ...run, model: model ?? undefined, tokens: input === null ? undefined : { input, output, cached }, costUsd: cost ?? undefined };
}

function bindReader(db: DatabaseSync, liveChat: string, now: () => number) {
  const recent = db.prepare(turnQuery.replace('%FILTER%', 'u.at >= ?'));
  const byChat = db.prepare(turnQuery.replace('%FILTER%', 'u.conversation_id = ?'));
  const chat = db.prepare(`SELECT title FROM ai_chats WHERE id = ? AND ${liveChat}`);
  return async ({ conversationId }: { conversationId?: string }) => {
    const at = now();
    const turns = (conversationId ? byChat.all(conversationId) : recent.all(at - 30 * dayMs)) as TurnRow[];
    return summarizeChatUsage({ turns: turns.map(readTurn), now: at, conversationId, title: (id) => {
      const row = chat.get(id) as { title: string | null } | undefined;
      return row && { title: row.title && redactSecrets({ input: row.title }) };
    } });
  };
}

export function bindChatUsage({ db, liveChat, sqliteTransaction }: { db: DatabaseSync; liveChat: string; sqliteTransaction: ChatSqliteTransaction },
  { now = Date.now } = {}) {
  const write = bindWriter(db, sqliteTransaction);
  return {
    backfill: () => backfill(db, write),
    read: bindReader(db, liveChat, now),
    record: (run: Link) => {
      const { at } = db.prepare(timeQuery).get(run.runId) as { at: number | null };
      if (at !== null) write({ ...run, at }, db.prepare(eventQuery).all(run.runId) as { data: string }[]);
    },
  };
}
