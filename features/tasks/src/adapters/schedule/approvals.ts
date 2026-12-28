import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CommandRefusal } from '@difm/commands';
import { redactSecrets, type ApprovalRow, type ApprovalSubject, type DesktopScheduleInput, type ScheduleApprovalView } from '@difm/contracts';
import type { JobContext } from '@difm/scheduler';
import { canonicalCommandInput } from '@jini-ai/core';
import { createRoutineActionGate, type RoutineApprovedAction } from '@jini-ai/daemon';

/**
 * Stores what a person allowed for each schedule. Jini's routine action gate does all the matching:
 * tool, target, revision, content and the number of calls in a run.
 */
type Ports = { db: DatabaseSync; now: () => number; changed: () => void; find: (id: string) => DesktopScheduleInput | undefined };
type Stored = { id: string; identity: string; tool_id: string; title: string; rows: string; spends: number;
  asked_input: string; approved_input: string | null; max_calls: number | null };

const pendingLimit = 20;
const contentPolicy = { targetFields: ['target', 'revision', 'basis'], contentFields: ['content'] };

const digest = (value: unknown) => createHash('sha256')
  .update(canonicalCommandInput(JSON.parse(JSON.stringify(value ?? null)))).digest('hex');

/** A grant is given for one job and one delivery target. */
export const grantBasis = ({ job, delivery }: Pick<DesktopScheduleInput, 'job' | 'delivery'>) => digest({ job, delivery });

const shownRows = (rows: ApprovalRow[]) => JSON.stringify(rows.map(({ label, value }) => ({ label, value: redactSecrets({ input: value }) })));

function initializeApprovalStorage(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS scheduler_approvals (
      id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL, identity TEXT NOT NULL, tool_id TEXT NOT NULL, title TEXT NOT NULL,
      rows TEXT NOT NULL, spends INTEGER NOT NULL, asked_at INTEGER NOT NULL, asked_input TEXT NOT NULL,
      approved_input TEXT, approved_rows TEXT, max_calls INTEGER, UNIQUE (schedule_id, identity)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS scheduler_approval_settings (schedule_id TEXT PRIMARY KEY, allow_content_changes INTEGER NOT NULL) STRICT;`);
}

function approvalQueries(db: DatabaseSync) {
  const granted = db.prepare('SELECT * FROM scheduler_approvals WHERE schedule_id = ? AND max_calls IS NOT NULL ORDER BY id');
  const setting = db.prepare('SELECT allow_content_changes AS allow FROM scheduler_approval_settings WHERE schedule_id = ?');
  const allowsContent = (scheduleId: string) => (setting.get(scheduleId) as { allow: number } | undefined)?.allow !== 0;
  const grants = (scheduleId: string) => granted.all(scheduleId) as (Stored & { approved_rows: string })[];
  /** Changes when a grant or the setting does, so a run in progress stops using what was removed. */
  const version = (scheduleId: string) => JSON.stringify([allowsContent(scheduleId),
    grants(scheduleId).map(({ id, approved_input, max_calls }) => [id, approved_input, max_calls])]);
  return { grants, allowsContent, version };
}

function bindRequests({ db, now, changed }: Pick<Ports, 'db' | 'now' | 'changed'>) {
  const upsert = db.prepare(`INSERT INTO scheduler_approvals (id, schedule_id, identity, tool_id, title, rows, spends, asked_at, asked_input)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (schedule_id, identity) DO UPDATE SET
    title = excluded.title, rows = excluded.rows, spends = excluded.spends, asked_at = excluded.asked_at, asked_input = excluded.asked_input`);
  const trim = db.prepare(`DELETE FROM scheduler_approvals WHERE schedule_id = ? AND max_calls IS NULL AND id NOT IN
    (SELECT id FROM scheduler_approvals WHERE schedule_id = ? AND max_calls IS NULL ORDER BY asked_at DESC LIMIT ?)`);
  return (scheduleId: string, subject: ApprovalSubject, input: { target: string; revision: string; basis: string; content: string }) => {
    const { content: _content, ...fixed } = input;
    upsert.run(randomUUID(), scheduleId, digest({ tool: subject.toolId, ...fixed }), subject.toolId, subject.title,
      shownRows(subject.rows), subject.spends ? 1 : 0, now(), JSON.stringify(input));
    trim.run(scheduleId, scheduleId, pendingLimit);
    changed();
  };
}

function bindGate({ queries, ask, find }: {
  queries: ReturnType<typeof approvalQueries>; ask: ReturnType<typeof bindRequests>; find: Ports['find'];
}) {
  return (context: Pick<JobContext, 'scheduleId' | 'trigger' | 'record'>) => {
    const { scheduleId } = context;
    const opened = queries.version(scheduleId);
    const actions: RoutineApprovedAction[] = queries.grants(scheduleId).map((row) => ({ toolId: row.tool_id,
      input: JSON.parse(row.approved_input!), varyingContent: { fields: ['content'], maxCallsPerRun: row.max_calls! } }));
    // Somebody starting a run by hand is there to answer a card.
    const gate = context.trigger === 'manual' ? undefined : createRoutineActionGate({ actions }, {
      contentPolicies: Object.fromEntries(actions.map(({ toolId }) => [toolId, contentPolicy])),
      allowContentChanges: queries.allowsContent(scheduleId),
    });
    return (subject: ApprovalSubject) => {
      const schedule = find(scheduleId);
      if (!schedule) return false;
      const input = { target: digest(subject.target), revision: digest(subject.revision), basis: grantBasis(schedule), content: digest(subject.content) };
      // A purchase or payment always asks.
      if (!subject.spends && queries.version(scheduleId) === opened
        && gate?.claim({ executionId: randomUUID(), toolId: subject.toolId, input })) {
        context.record({ text: `Used a saved approval: ${subject.title} ${subject.rows.map(({ label, value }) => `${label}: ${value}`).join(' · ')}`.slice(0, 500) });
        return true;
      }
      ask(scheduleId, subject, input);
      return false;
    };
  };
}

function bindViews({ db, changed, find, queries }: Pick<Ports, 'db' | 'changed' | 'find'> & { queries: ReturnType<typeof approvalQueries> }) {
  const requests = db.prepare(`SELECT * FROM scheduler_approvals WHERE schedule_id = ?
    AND (max_calls IS NULL OR asked_input != approved_input) ORDER BY asked_at DESC`);
  const grant = db.prepare(`UPDATE scheduler_approvals SET approved_input = asked_input, approved_rows = rows, max_calls = ?
    WHERE id = ? AND schedule_id = ? AND spends = 0`);
  const revoke = db.prepare('DELETE FROM scheduler_approvals WHERE id = ? AND schedule_id = ?');
  const saveSetting = db.prepare(`INSERT INTO scheduler_approval_settings VALUES (?, ?)
    ON CONFLICT (schedule_id) DO UPDATE SET allow_content_changes = excluded.allow_content_changes`);
  const assertSchedule = (id: string) => {
    if (!find(id)) throw new CommandRefusal('INPUT', 'This schedule is unavailable.');
  };
  const list = (id: string): ScheduleApprovalView => {
    assertSchedule(id);
    return {
      allowContentChanges: queries.allowsContent(id),
      grants: queries.grants(id).map((row) => ({ id: row.id, title: row.title, rows: JSON.parse(row.approved_rows), maxCallsPerRun: row.max_calls! })),
      requests: (requests.all(id) as Stored[]).map((row) => ({ id: row.id, title: row.title, rows: JSON.parse(row.rows), spends: row.spends === 1 })),
    };
  };
  const updated = (id: string) => { changed(); return list(id); };
  return {
    list,
    allow: ({ id, requestId, maxCallsPerRun }: { id: string; requestId: string; maxCallsPerRun: number }) => {
      assertSchedule(id);
      if (!grant.run(maxCallsPerRun, requestId, id).changes) throw new CommandRefusal('INPUT', 'This request cannot be allowed.');
      return updated(id);
    },
    remove: ({ id, grantId }: { id: string; grantId: string }) => { assertSchedule(id); revoke.run(grantId, id); return updated(id); },
    setContentChanges: ({ id, allow }: { id: string; allow: boolean }) => { assertSchedule(id); saveSetting.run(id, allow ? 1 : 0); return updated(id); },
  };
}

export function bindScheduleApprovals(ports: Ports) {
  const { db } = ports;
  initializeApprovalStorage(db);
  const queries = approvalQueries(db);
  const removeAll = db.prepare('DELETE FROM scheduler_approvals WHERE schedule_id = ?');
  const removeSetting = db.prepare('DELETE FROM scheduler_approval_settings WHERE schedule_id = ?');
  return {
    ...bindViews({ ...ports, queries }),
    forRun: bindGate({ queries, ask: bindRequests(ports), find: ports.find }),
    end: (id: string) => { removeAll.run(id); },
    purge: (id: string) => { removeAll.run(id); removeSetting.run(id); },
  };
}
