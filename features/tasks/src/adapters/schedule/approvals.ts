import { bindScheduleSpending } from './spending.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CommandRefusal } from '@difm/commands';
import { defaultBrowserAccess, redactSecrets, type ApprovalRow, type ApprovalSubject, type DesktopScheduleInput,
  type ScheduleLimit, type ScheduleApprovalView } from '@difm/contracts';
import type { JobContext } from '@difm/scheduler';
import { canonicalCommandInput } from '@jini-ai/core';
import { createRoutineActionGate, type RoutineApprovedAction } from '@jini-ai/daemon';

/**
 * Stores what a person allowed for each schedule. Jini's routine action gate does all the matching:
 * tool, target, revision, content and the number of calls in a run. The app's storage migrations make the tables.
 */
type Ports = { notifyApproval?: (runId: string) => void; db: DatabaseSync; now: () => number; changed: () => void; find: (id: string) => DesktopScheduleInput | undefined };
type Stored = { id: string; identity: string; tool_id: string; title: string; rows: string; spends: number;
  asked_input: string; approved_input: string | null; max_calls: number | null };

const pendingLimit = 20;
const contentPolicy = { targetFields: ['target', 'revision', 'basis'], contentFields: ['content'] };

const digest = (value: unknown) => createHash('sha256')
  .update(canonicalCommandInput(JSON.parse(JSON.stringify(value ?? null)))).digest('hex');

type Work = Pick<DesktopScheduleInput, 'job' | 'delivery'>;

/** A grant is given for one job and one delivery target. */
const grantBasis = ({ job, delivery }: Work) => digest({ job, delivery });

/** A job stored without a browser access value runs with the default, so it is the same work as one that says so. */
const workBasis = ({ job, delivery }: Work) => grantBasis({ delivery, job: job.handler !== 'run-prompt' ? job
  : { ...job, input: { ...job.input, browserAccess: job.input.browserAccess ?? defaultBrowserAccess } } });

/** Grants end when the work changes. The same work stored in another form takes its grants with it. */
function bindCarry(db: DatabaseSync, end: (id: string) => void) {
  const rows = db.prepare('SELECT id, tool_id, asked_input, approved_input FROM scheduler_approvals WHERE schedule_id = ?');
  const move = db.prepare('UPDATE scheduler_approvals SET identity = ?, asked_input = ?, approved_input = ? WHERE id = ?');
  return (scheduleId: string, before: Work, after: Work) => {
    if (workBasis(before) !== workBasis(after)) return end(scheduleId);
    const from = grantBasis(before);
    const basis = grantBasis(after);
    if (from === basis) return;
    const moved = (text: string | null) => {
      const input = text === null ? undefined : JSON.parse(text);
      return input?.basis === from ? JSON.stringify({ ...input, basis }) : text;
    };
    for (const row of rows.all(scheduleId) as Pick<Stored, 'id' | 'tool_id' | 'asked_input' | 'approved_input'>[]) {
      const asked = moved(row.asked_input)!;
      const { content: _content, ...fixed } = JSON.parse(asked);
      move.run(digest({ tool: row.tool_id, ...fixed }), asked, moved(row.approved_input), row.id);
    }
  };
}

const shownRows = (rows: ApprovalRow[]) => JSON.stringify(rows.map(({ label, value }) => ({ label, value: redactSecrets({ input: value }) })));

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

function bindGate({ queries, ask, find, spending, notifyApproval }: {
  queries: ReturnType<typeof approvalQueries>; ask: ReturnType<typeof bindRequests>; find: Ports['find'];
  spending: ReturnType<typeof bindScheduleSpending>; notifyApproval: Ports['notifyApproval'];
}) {
  return (context: JobContext) => {
    const spend = spending.forRun(context);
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
      const refused = () => {
        // The schedule editor offers an Allow button for ordinary requests. Deletions can never be saved.
        if (!subject.deletes) ask(scheduleId, subject, input);
        if (context.trigger !== 'manual') notifyApproval?.(context.runId);
        return false;
      };
      const used = () => {
        context.record({ text: redactSecrets({ input: `Used a saved approval: ${subject.title} ${subject.rows.map(({ label, value }) => `${label}: ${value}`).join(' · ')}` }).slice(0, 500) });
        return true;
      };
      // Original policy before the schedule changes below.
      // A purchase or payment always asks.
      // A purchase, payment or deletion always asks, even when an older grant still matches.
      if (subject.spends || subject.deletes || !subject.revision || queries.version(scheduleId) !== opened) return refused();
      if (!gate?.claim({ executionId: randomUUID(), toolId: subject.toolId, input })) return refused();
      if (subject.toolId !== 'plugin.callRead') return used();
      if (!spend) return refused();
      return spend(subject).then((allowed) => allowed ? used() : refused());
    };
  };
}

/** A pending row can be overwritten while its previous content is still on screen. */
function requestId({ id, asked_input, title, rows, spends }: Stored) {
  return digest([id, asked_input, title, rows, spends]);
}

function bindViews({ db, changed, find, queries, spending }: Pick<Ports, 'db' | 'changed' | 'find'> & { spending: ReturnType<typeof bindScheduleSpending>; queries: ReturnType<typeof approvalQueries> }) {
  const requests = db.prepare(`SELECT * FROM scheduler_approvals WHERE schedule_id = ?
    AND (max_calls IS NULL OR asked_input != approved_input) ORDER BY asked_at DESC`);
  const pending = (id: string) => requests.all(id) as Stored[];
  const grant = db.prepare(`UPDATE scheduler_approvals SET approved_input = asked_input, approved_rows = rows, max_calls = ?
    WHERE id = ? AND schedule_id = ? AND spends = 0 AND asked_input = ?`);
  const revoke = db.prepare('DELETE FROM scheduler_approvals WHERE id = ? AND schedule_id = ?');
  const clearPendingChange = db.prepare(`UPDATE scheduler_approvals SET asked_input = approved_input, rows = approved_rows, spends = 0
    WHERE id = ? AND schedule_id = ?`);
  const saveSetting = db.prepare(`INSERT INTO scheduler_approval_settings VALUES (?, ?)
    ON CONFLICT (schedule_id) DO UPDATE SET allow_content_changes = excluded.allow_content_changes`);
  const assertSchedule = (id: string) => {
    if (!find(id)) throw new CommandRefusal('INPUT', 'This schedule is unavailable.');
  };
  const list = (id: string): ScheduleApprovalView => {
    assertSchedule(id);
    const limit = spending.limit(id);
    return {
      ...(limit && { limit }),
      allowContentChanges: queries.allowsContent(id),
      grants: queries.grants(id).map((row) => ({ id: row.id, title: row.title, rows: JSON.parse(row.approved_rows), maxCallsPerRun: row.max_calls! })),
      requests: pending(id).map((row) => ({ id: requestId(row), title: row.title, rows: JSON.parse(row.rows), spends: row.spends === 1,
        ...(row.max_calls !== null && { replacesGrantId: row.id }) })),
    };
  };
  const updated = (id: string) => { changed(); return list(id); };
  const findRequest = (id: string, shown: string) => {
    assertSchedule(id);
    const row = pending(id).find((current) => requestId(current) === shown);
    if (!row) throw new CommandRefusal('CHANGED', 'This request changed. Review the current request before deciding.');
    return row;
  };
  return {
    list,
    setLimit: ({ id, limit }: { id: string; limit: ScheduleLimit | null }) => { assertSchedule(id); spending.set(id, limit); return updated(id); },
    allow: ({ id, requestId: shown, maxCallsPerRun }: { id: string; requestId: string; maxCallsPerRun: number }) => {
      const row = findRequest(id, shown);
      if (!grant.run(maxCallsPerRun, row.id, id, row.asked_input).changes) throw new CommandRefusal('INPUT', 'This request cannot be allowed.');
      return updated(id);
    },
    dismiss: ({ id, requestId: shown }: { id: string; requestId: string }) => {
      const row = findRequest(id, shown);
      if (row.max_calls === null) revoke.run(row.id, id);
      else clearPendingChange.run(row.id, id);
      return updated(id);
    },
    remove: ({ id, grantId }: { id: string; grantId: string }) => { assertSchedule(id); revoke.run(grantId, id); return updated(id); },
    setContentChanges: ({ id, allow }: { id: string; allow: boolean }) => { assertSchedule(id); saveSetting.run(id, allow ? 1 : 0); return updated(id); },
  };
}

export function bindScheduleApprovals(ports: Ports) {
  const { db } = ports;
  const queries = approvalQueries(db);
  const spending = bindScheduleSpending(db, ports.now);
  const removeAll = db.prepare('DELETE FROM scheduler_approvals WHERE schedule_id = ?');
  const removeSetting = db.prepare('DELETE FROM scheduler_approval_settings WHERE schedule_id = ?');
  const end = (id: string) => { removeAll.run(id); spending.set(id, null); };
  return {
    ...bindViews({ ...ports, queries, spending }),
    forRun: bindGate({ queries, spending, notifyApproval: ports.notifyApproval, ask: bindRequests(ports), find: ports.find }),
    carry: bindCarry(db, end),
    end,
    purge: (id: string) => { removeAll.run(id); spending.set(id, null); removeSetting.run(id); },
  };
}
