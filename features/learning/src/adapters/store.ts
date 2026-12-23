import type { DatabaseSync } from 'node:sqlite';
import { defaultLearningSettings, learningSettingsValue, type LearningEvent, type LearningSettings } from '@difm/contracts/learning';

type Row = Record<string, unknown>;
export const learningPageSize = 30;

function toEvent(row: Row): LearningEvent {
  return {
    id: String(row['id']), groupId: String(row['group_id']), kind: row['kind'] as LearningEvent['kind'], action: row['action'] as LearningEvent['action'],
    targetKey: String(row['target_key']), beforeText: (row['before_text'] as string | null) ?? null, afterText: (row['after_text'] as string | null) ?? null,
    risk: row['risk'] as LearningEvent['risk'], riskReasons: JSON.parse(String(row['risk_reasons'])) as string[], status: row['status'] as LearningEvent['status'],
    trigger: row['cause'] as LearningEvent['trigger'], sourceRunId: (row['source_run_id'] as string | null) ?? null,
    sourceConversationId: (row['source_conversation_id'] as string | null) ?? null, sourceMessageId: (row['source_message_id'] as string | null) ?? null,
    createdAt: Number(row['created_at']), decidedAt: row['decided_at'] === null ? null : Number(row['decided_at']), undoOf: (row['undo_of'] as string | null) ?? null,
  };
}

export type MemoryRow = { id: string; text: string; kind: 'fact' | 'preference' | 'instruction'; state: 'accepted' | 'candidate'; source: 'user' | 'assistant'; conversationId: string; sourceRunId: string | null };

function createManualSaveStore({ db }: { db: DatabaseSync }) {
  const markManualSave = db.prepare(`UPDATE learning_events
    SET saved_manually = 1, decided_at = CASE WHEN status = 'pending' THEN ? ELSE decided_at END, status = 'applied'
    WHERE target_key = ? AND kind = 'memory' AND status IN ('pending', 'applied')`);
  const manualSave = db.prepare('SELECT 1 FROM learning_events WHERE id = ? AND saved_manually = 1');
  return {
    markManualSave: (id: string, at: number) => { markManualSave.run(at, id); },
    wasSavedManually: (id: string) => manualSave.get(id) !== undefined,
  };
}

function createEventStore({ db }: { db: DatabaseSync }) {
  const insertEvent = db.prepare(`INSERT INTO learning_events (id, group_id, kind, action, target_key, before_text, after_text, risk, risk_reasons, status, cause,
    source_run_id, source_conversation_id, source_message_id, created_at, decided_at, undo_of) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const selectEvent = db.prepare('SELECT * FROM learning_events WHERE id = ?');
  const laterEdit = db.prepare(`SELECT 1 FROM learning_events AS later JOIN learning_events AS original ON original.id = ?
    WHERE later.kind = 'memory' AND later.action = 'edited' AND later.status = 'applied'
      AND later.target_key = original.target_key AND later.rowid > original.rowid LIMIT 1`);
  const selectMemory = db.prepare('SELECT id, text, kind, state, source, conversation_id, source_run_id FROM memory_entries WHERE id = ?');
  return {
    insert: (event: LearningEvent) => {
      insertEvent.run(event.id, event.groupId, event.kind, event.action, event.targetKey, event.beforeText, event.afterText, event.risk, JSON.stringify(event.riskReasons),
        event.status, event.trigger, event.sourceRunId, event.sourceConversationId, event.sourceMessageId, event.createdAt, event.decidedAt, event.undoOf);
      return event;
    },
    get: (id: string) => { const row = selectEvent.get(id); return row ? toEvent(row) : undefined; },
    hasLaterEdit: (id: string) => laterEdit.get(id) !== undefined,
    settle: ({ id, status, decidedAt, afterText }: { id: string; status: LearningEvent['status']; decidedAt: number; afterText?: string }) => {
      db.prepare('UPDATE learning_events SET status = ?, decided_at = ?, after_text = COALESCE(?, after_text) WHERE id = ?').run(status, decidedAt, afterText ?? null, id);
    },
    retext: ({ id, text }: { id: string; text: string }) => { db.prepare('UPDATE learning_events SET after_text = ? WHERE id = ?').run(text, id); },
    attachMessage: ({ runId, conversationId, messageId }: { runId: string; conversationId: string; messageId: string }) => {
      db.prepare('UPDATE learning_events SET source_conversation_id = ?, source_message_id = ? WHERE source_run_id = ? AND source_message_id IS NULL').run(conversationId, messageId, runId);
    },
    handledInRun: (runId: string) => Boolean(db.prepare("SELECT 1 FROM learning_events WHERE source_run_id = ? AND kind = 'memory' AND action IN ('added', 'blocked') LIMIT 1").get(runId)),
    appliedInRun: (runId: string) => Number((db.prepare("SELECT COUNT(*) AS n FROM learning_events WHERE source_run_id = ? AND status = 'applied' AND action IN ('added', 'edited')").get(runId) as Row)['n']),
    feed: ({ status, kind, query, messageId, runId, targetKey, offset = 0 }: { status?: string; kind?: string; query?: string; messageId?: string; runId?: string; targetKey?: string; offset?: number }) => {
      const where: string[] = []; const args: (string | number)[] = [];
      if (status) { where.push('status = ?'); args.push(status); }
      if (kind) { where.push('kind = ?'); args.push(kind); }
      if (messageId) { where.push('source_message_id = ?'); args.push(messageId); }
      if (runId) { where.push('source_run_id = ?'); args.push(runId); }
      if (targetKey) { where.push('target_key = ?'); args.push(targetKey); }
      if (query) { where.push("(after_text LIKE ? ESCAPE '\\' OR before_text LIKE ? ESCAPE '\\')"); const like = `%${query.replace(/[\\%_]/gu, '\\$&')}%`; args.push(like, like); }
      const rows = db.prepare(`SELECT * FROM learning_events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
        .all(...args, learningPageSize + 1, offset);
      return { events: rows.slice(0, learningPageSize).map(toEvent), nextOffset: rows.length > learningPageSize ? offset + learningPageSize : null };
    },
    pendingCount: () => Number((db.prepare("SELECT COUNT(*) AS n FROM learning_events WHERE status = 'pending'").get() as Row)['n']),
    memory: (id: string): MemoryRow | undefined => {
      const row = selectMemory.get(id);
      return row ? { id: String(row['id']), text: String(row['text']), kind: row['kind'] as MemoryRow['kind'], state: row['state'] as MemoryRow['state'],
        source: row['source'] as MemoryRow['source'], conversationId: String(row['conversation_id']), sourceRunId: (row['source_run_id'] as string | null) ?? null } : undefined;
    },
    unledgeredCandidates: (): MemoryRow[] => db.prepare(`SELECT id, text, kind, state, source, conversation_id, source_run_id FROM memory_entries WHERE state = 'candidate'
      AND id NOT IN (SELECT target_key FROM learning_events WHERE status = 'pending' AND kind = 'memory')`).all().map((row) => ({ id: String(row['id']), text: String(row['text']),
      kind: row['kind'] as MemoryRow['kind'], state: 'candidate' as const, source: row['source'] as MemoryRow['source'], conversationId: String(row['conversation_id']), sourceRunId: (row['source_run_id'] as string | null) ?? null })),
  };
}

function createSettingsStore({ db }: { db: DatabaseSync }) {
  return {
    settings: (): LearningSettings => {
      const row = db.prepare('SELECT value FROM learning_settings WHERE id = 1').get();
      if (!row) return defaultLearningSettings;
      const parsed = learningSettingsValue.safeParse({ ...defaultLearningSettings, ...JSON.parse(String(row['value'])) });
      return parsed.success ? parsed.data : defaultLearningSettings;
    },
    saveSettings: (value: LearningSettings) => {
      db.prepare('INSERT INTO learning_settings (id, value) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value').run(JSON.stringify(value));
    },
    reviewsOn: (day: string) => Number((db.prepare('SELECT count FROM learning_review_days WHERE day = ?').get(day) as Row | undefined)?.['count'] ?? 0),
    countReview: (day: string) => {
      db.prepare('INSERT INTO learning_review_days (day, count) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET count = count + 1').run(day);
      db.prepare('DELETE FROM learning_review_days WHERE day < ?').run(new Date(Date.parse(day) - 14 * 86_400_000).toISOString().slice(0, 10));
    },
  };
}

/** What a skill row needs beyond the feed, and which messages the person typed in the app. */
function createSkillStore({ db }: { db: DatabaseSync }) {
  return {
    linkSkill: ({ id, reviewId, baseVersionId }: { id: string; reviewId: string; baseVersionId: string | null }) => {
      db.prepare('UPDATE learning_events SET review_id = ?, base_version_id = ? WHERE id = ?').run(reviewId, baseVersionId, id);
    },
    skillLink: (id: string) => db.prepare('SELECT review_id AS reviewId, base_version_id AS baseVersionId FROM learning_events WHERE id = ?')
      .get(id) as { reviewId: string | null; baseVersionId: string | null } | undefined,
    byReview: (reviewId: string) => {
      const row = db.prepare('SELECT * FROM learning_events WHERE review_id = ?').get(reviewId);
      return row ? toEvent(row) : undefined;
    },
    /** Newest first. */
    skillEvents: (key: string) => db.prepare("SELECT * FROM learning_events WHERE kind = 'skill' AND target_key = ? ORDER BY rowid DESC").all(key).map(toEvent),
    curatorEvents: () => db.prepare("SELECT * FROM learning_events WHERE kind = 'curator'").all().map(toEvent),
    /** Skills that were created without the person, so their number can be capped. */
    autoSkillKeys: () => db.prepare("SELECT DISTINCT target_key AS key FROM learning_events WHERE kind = 'skill' AND action = 'added' AND status = 'applied' AND risk = 'safe'")
      .all().map((row) => String(row['key'])),
    addTyped: (messageId: string) => { db.prepare('INSERT OR IGNORE INTO learning_typed_messages (message_id) VALUES (?)').run(messageId); },
    typed: (messageId: string) => db.prepare('SELECT 1 FROM learning_typed_messages WHERE message_id = ?').get(messageId) !== undefined,
  };
}

export function createLearningStore({ db }: { db: DatabaseSync }) {
  return { ...createEventStore({ db }), ...createManualSaveStore({ db }), ...createSettingsStore({ db }), ...createSkillStore({ db }) };
}
export type LearningStore = ReturnType<typeof createLearningStore>;
