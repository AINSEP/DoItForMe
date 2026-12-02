import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { ToolDescriptor } from '@jini-ai/core';
import type { ToolAttemptAuditSink } from '@jini-ai/core/contracts/site/daemon-tool-audit';
import type { ActivityBridge, ActivityQuery, ActivityRow } from '../contracts/activity.ts';
import { redactData, redactSecrets } from '../contracts/redaction.ts';

const pageSize = 50;
export const localOperator = 'desktop-operator';

export function isBrowserTool(name: string) {
  return /(?:^|[._/-])(?:computer(?:_use)?|browser|playwright|puppeteer|chrome(?:-?devtools)?)(?:$|[._/-])/i.test(name);
}

type Attempt = Pick<ActivityRow, 'runId' | 'principal' | 'agent' | 'tool' | 'source'> & {
  id?: string;
  input: unknown;
  descriptor?: ToolDescriptor;
};

const effectRisks = { none: 'read', 'mints-token': 'credential', 'deletes-durable-state': 'destructive', 'mutates-durable-state': 'write' } as const;
const approvalRisks = { read: 'read', edit: 'write', trash: 'destructive', delete: 'destructive',
  'restore-over-existing': 'destructive', publish: 'write', 'replace-secret': 'credential', escalation: 'credential' } as const;

function riskOf(descriptor?: ToolDescriptor): ActivityRow['risk'] {
  if (!descriptor) return 'unclassified';
  const classification = descriptor.metadata?.approval?.class;
  if (classification) return approvalRisks[classification];
  const effect = descriptor.sideEffects;
  if (effect) return effectRisks[effect];
  if (descriptor.readOnly === true) return 'read';
  if (descriptor.readOnly === false) return 'write';
  return 'unclassified';
}

function defaultApproval(descriptor?: ToolDescriptor): ActivityRow['approval'] {
  if (!descriptor) return 'unknown';
  return descriptor.requiresConfirmation || descriptor.metadata?.approval
    ? 'required' : 'not-required';
}

function orderedJson(_key: string, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : Number(left > right)));
}

function listActivity(db: DatabaseSync): ActivityBridge['list'] {
  return async (query: ActivityQuery) => {
    const where: string[] = [];
    const args: SQLInputValue[] = [];
    if (query.view === 'gaps') where.push("source IN ('native', 'browser')");
    if (query.before) { where.push('seq < ?'); args.push(query.before); }
    for (const field of ['source', 'risk', 'approval', 'outcome'] as const) {
      if (query[field]) { where.push(`${field} = ?`); args.push(query[field]); }
    }
    for (const field of ['tool', 'principal'] as const) {
      if (query[field]) {
        where.push(`instr(lower(${field}), lower(?)) > 0`);
        args.push(redactSecrets({ input: query[field] }));
      }
    }
    const rows = db.prepare(`SELECT seq AS cursor, at, run_id AS runId, principal, agent, tool, source, risk, approval,
      outcome, digest, duration_ms AS durationMs, login_site AS loginSite, login_username AS loginUsername FROM tool_attempts
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq DESC LIMIT ${pageSize + 1}`).all(...args) as ActivityRow[];
    const page = rows.slice(0, pageSize);
    return { rows: page, ...(rows.length > pageSize ? { next: page.at(-1)?.cursor } : {}) };
  };
}

/** One row per attempt, with the requested phase persisted before any command can execute. */
export function createToolActivity(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS tool_attempts (
    seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL,
    run_id TEXT NOT NULL, principal TEXT NOT NULL, agent TEXT NOT NULL, tool TEXT NOT NULL,
    source TEXT NOT NULL, risk TEXT NOT NULL, approval TEXT NOT NULL, outcome TEXT NOT NULL,
    digest TEXT NOT NULL, duration_ms INTEGER
  ) STRICT;
  CREATE INDEX IF NOT EXISTS tool_attempts_run ON tool_attempts(run_id, source);`);
  const columns = db.prepare('PRAGMA table_info(tool_attempts)').all();
  if (!columns.some(({ name }) => name === 'login_site')) db.exec('ALTER TABLE tool_attempts ADD COLUMN login_site TEXT');
  if (!columns.some(({ name }) => name === 'login_username')) db.exec('ALTER TABLE tool_attempts ADD COLUMN login_username TEXT');
  const describeLogin = db.prepare('UPDATE tool_attempts SET login_site = ?, login_username = ? WHERE id = ?');
  const login = (id: string, { site, username }: { site: string; username: string }) => { describeLogin.run(site, username, id); };
  db.exec("UPDATE tool_attempts SET approval = 'abandoned' WHERE approval = 'pending' AND outcome = 'unknown'");
  const insert = db.prepare(`INSERT OR IGNORE INTO tool_attempts
    (id, at, run_id, principal, agent, tool, source, risk, approval, outcome, digest)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unknown', ?)`);
  const settle = db.prepare('UPDATE tool_attempts SET outcome = ?, duration_ms = ? WHERE id = ? AND duration_ms IS NULL');
  const classify = db.prepare('UPDATE tool_attempts SET risk = ? WHERE id = ?');
  const approve = db.prepare('UPDATE tool_attempts SET approval = ? WHERE id = ?');
  const digestKey = randomBytes(32);
  const digest = (input: unknown) => createHmac('sha256', digestKey).update(JSON.stringify(redactData(input), orderedJson) ?? 'undefined').digest('hex');
  const begin = ({ id = randomUUID(), input, descriptor, ...identity }: Attempt) => {
    const { runId, principal, source } = identity;
    const agent = redactSecrets({ input: identity.agent });
    const tool = redactSecrets({ input: identity.tool });
    insert.run(id, new Date().toISOString(), runId, principal, agent, tool.slice(0, 160), source, riskOf(descriptor), defaultApproval(descriptor), digest(input));
    return id;
  };
  const finish = (id: string, outcome: ActivityRow['outcome'], durationMs: number) => {
    settle.run(outcome, Math.max(0, Math.round(durationMs)), id);
  };
  const approval = (id: string, value: ActivityRow['approval']) => { approve.run(value, id); };
  const risk = (id: string, value: ActivityRow['risk']) => { classify.run(value, id); };
  return { begin, finish, approval, risk, login, list: listActivity(db) };
}

export type ToolActivity = ReturnType<typeof createToolActivity>;
export type AttemptIdentity = Parameters<ToolAttemptAuditSink['append']>[0];
