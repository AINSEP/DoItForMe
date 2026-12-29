import { auditRetentionRows } from './command-operations.ts';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { ToolDescriptor } from '@jini-ai/core';
import type { ToolAttemptAuditSink } from '@jini-ai/core/contracts/site/daemon-tool-audit';
import type { ActivityBridge, ActivityQuery, ActivityRow } from '@difm/contracts';
import { redactData, redactSecrets } from '@difm/contracts';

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

const effectRisks = { none: 'read', 'mints-token': 'credential', 'deletes-durable-state': 'destructive', 'mutates-durable-state': 'write',
  // Spending money can't be undone, so it ranks with destructive changes.
  'spends-money': 'destructive' } as const;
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

type ListFilters = { since?: string; changesOnly?: boolean };
type ChatRow = Pick<ActivityRow, 'cursor' | 'at' | 'tool' | 'source' | 'risk' | 'approval' | 'outcome'>;
const chatColumns = 'seq AS cursor, at, tool, source, risk, approval, outcome';
const ownerColumns = chatColumns + ', run_id AS runId, principal, agent, digest, duration_ms AS durationMs, login_site AS loginSite, login_username AS loginUsername';

function queryFilters(query: ActivityQuery) {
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
  return { where, args };
}

function listActivity<T extends ChatRow>(db: DatabaseSync, audience: 'owner' | 'chat') {
  const columns = audience === 'chat' ? chatColumns : ownerColumns;
  return async (query: ActivityQuery, { since, changesOnly }: ListFilters = {}) => {
    const { where, args } = queryFilters(query);
    if (audience === 'chat') { where.push('principal = ?'); args.push(localOperator); }
    if (since) { where.push('at >= ?'); args.push(since); }
    if (changesOnly) where.push("risk IN ('write', 'destructive', 'credential') AND outcome IN ('completed', 'partial-failure')");
    const rows = db.prepare(`SELECT ${columns} FROM tool_attempts
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq DESC LIMIT ${pageSize + 1}`).all(...args) as T[];
    const page = rows.slice(0, pageSize);
    return { rows: page, ...(rows.length > pageSize ? { next: page.at(-1)?.cursor } : {}) };
  };
}

function pruneToolActivity(db: DatabaseSync) {
  // Leave legacy rows unmarked even when an existing attempt is resumed or settled.
  db.exec(`CREATE INDEX IF NOT EXISTS tool_attempts_retention ON tool_attempts(retained_from)
    WHERE retained_from IS NOT NULL AND risk = 'read' AND approval = 'not-required' AND outcome = 'completed'`);
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const eligible = `retained_from IS NOT NULL AND risk = 'read'
    AND approval = 'not-required' AND outcome = 'completed' AND login_site IS NULL`;
  db.prepare(`DELETE FROM tool_attempts WHERE ${eligible} AND seq NOT IN (
    SELECT seq FROM tool_attempts WHERE ${eligible} AND retained_from >= ?
    ORDER BY retained_from DESC, seq DESC LIMIT ?)`).run(cutoff, auditRetentionRows);
}

/** One row per attempt, with the requested phase persisted before any command can execute. */
export function createToolActivity(db: DatabaseSync) {
  pruneToolActivity(db);
  const describeLogin = db.prepare('UPDATE tool_attempts SET login_site = ?, login_username = ? WHERE id = ?');
  const login = (id: string, { site, username }: { site: string; username: string }) => { describeLogin.run(site, username, id); };
  db.exec("UPDATE tool_attempts SET approval = 'abandoned' WHERE approval = 'pending' AND outcome = 'unknown'");
  const insert = db.prepare(`INSERT OR IGNORE INTO tool_attempts
    (id, at, run_id, principal, agent, tool, source, risk, approval, outcome, digest, retained_from)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unknown', ?, ?)`);
  const settle = db.prepare('UPDATE tool_attempts SET outcome = ?, duration_ms = ? WHERE id = ? AND duration_ms IS NULL');
  const classify = db.prepare('UPDATE tool_attempts SET risk = ? WHERE id = ?');
  const approve = db.prepare('UPDATE tool_attempts SET approval = ? WHERE id = ?');
  const digestKey = randomBytes(32);
  const digest = (input: unknown) => createHmac('sha256', digestKey).update(JSON.stringify(redactData(input), orderedJson) ?? 'undefined').digest('hex');
  const begin = ({ id = randomUUID(), input, descriptor, ...identity }: Attempt) => {
    const { runId, principal, source } = identity;
    const agent = redactSecrets({ input: identity.agent });
    const tool = redactSecrets({ input: identity.tool });
    insert.run(id, new Date().toISOString(), runId, principal, agent, tool.slice(0, 160), source, riskOf(descriptor), defaultApproval(descriptor), digest(input), Date.now());
    return id;
  };
  const finish = (id: string, outcome: ActivityRow['outcome'], durationMs: number) => {
    settle.run(outcome, Math.max(0, Math.round(durationMs)), id);
  };
  const approval = (id: string, value: ActivityRow['approval']) => { approve.run(value, id); };
  const risk = (id: string, value: ActivityRow['risk']) => { classify.run(value, id); };
  type Unavailable = Awaited<ReturnType<ActivityBridge['list']>>['unavailable'];
  let unavailable: Unavailable;
  const setUnavailable = (tools: Unavailable) => { unavailable = tools; };
  const withStartup = <T extends ChatRow>(read: ReturnType<typeof listActivity<T>>) =>
    async (...args: Parameters<typeof read>) => ({ ...await read(...args), ...(unavailable?.length ? { unavailable } : {}) });
  return { begin, finish, approval, risk, login, setUnavailable,
    list: withStartup(listActivity<ActivityRow>(db, 'owner')), listForChat: withStartup(listActivity<ChatRow>(db, 'chat')) };
}

export type ToolActivity = ReturnType<typeof createToolActivity>;
export type AttemptIdentity = Parameters<ToolAttemptAuditSink['append']>[0];
