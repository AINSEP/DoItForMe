import { CommandRefusal, revisionBinding, undoTrashReview } from '@difm/commands';
import { defineCommand, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';
import type { ActivityBridge, ActivityQuery, ActivityRow } from '@difm/contracts';
import { activityListInput, undoTargetInput } from './activity-input.ts';

type HistoryCaller = Caller & { timeZone?: string; historyAccess?: (id: string) => boolean };
type Filters = { since?: string; changesOnly?: boolean };
type ChatRow = Pick<ActivityRow, 'cursor' | 'at' | 'tool' | 'source' | 'risk' | 'approval' | 'outcome'>;
type Ports<C extends HistoryCaller> = {
  registry: Pick<CommandRegistry<C>, 'register' | 'undoTarget' | 'prepareUndo' | 'undoTrashes'>;
  list: (query: ActivityQuery, filters: Filters) => ReturnType<ActivityBridge['list']>;
  listForChat: (query: ActivityQuery, filters: Filters) => Promise<{ rows: ChatRow[]; next?: number }>;
  now: () => number;
  redactTool: (name: string) => string;
};

const hour = 3_600_000;

function sinceFor(period: z.output<typeof activityListInput>['period'], clock: () => number, timeZone?: string) {
  if (!period) return undefined;
  const now = clock();
  if (period === 'last-hour') return new Date(now - hour).toISOString();
  const format = new Intl.DateTimeFormat('en', { dateStyle: 'short', timeZone });
  const today = format.format(now);
  // Find the day boundary in the user's zone, including offset changes at midnight.
  let before = now - 48 * hour;
  let start = now;
  while (start - before > 1) {
    const middle = Math.floor((before + start) / 2);
    if (format.format(middle) === today) start = middle;
    else before = middle;
  }
  return new Date(start).toISOString();
}

export function registerActivityHistory<C extends HistoryCaller>({ registry, list, listForChat, now, redactTool }: Ports<C>) {
  const command = defineCommand<C>();
  registry.register(command({
    id: 'activity.list', risk: 'read', input: activityListInput, output: z.json(),
    description: 'List up to 50 recent assistant tool attempts or tool gaps with timestamps, tool names, sources, risks, approval states, and outcomes.\nUse when: Auditing what the assistant recently did or changed (use changesOnly: true with period: "today" or "last-hour"), or paginating older rows with before.\nDon\'t use when: Previewing the latest mutating turn to undo — use undo.target instead; checking who deleted a specific Trash item — use trash.audit instead.\nArguments: Optional view ("attempts" default, or "gaps"), period ("today" or "last-hour"), changesOnly (boolean), tool (max 120 chars), principal (max 120 chars), source ("command", "native", "browser"), risk ("read", "write", "destructive", "credential", "unclassified"), approval, outcome, and before (cursor integer from previous next).\nReturns: Object with rows (array of { cursor, at, tool, source, risk, approval, outcome } for agent callers; full ActivityRow for user callers) and optional next cursor. Does not include record titles or tool arguments.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if called outside an interactive chat without historyAccess or on invalid filter fields, or UNAVAILABLE if disabled.\nKeywords: activity log, recent actions, what changed today, tool audit history. Examples: "What changes did you make today?"; "Show my recent assistant activity in the last hour".',
    example: { changesOnly: true, period: 'today' },
    apply: async ({ period, changesOnly, ...query }, caller) => {
      const filters = { since: sinceFor(period, now, caller.timeZone), changesOnly };
      if (caller.actor === 'user') return list(query, filters);
      if (!caller.historyAccess) throw new CommandRefusal('INPUT', 'Activity is available in an interactive chat.');
      const page = await listForChat(query, filters);
      return { ...page, rows: page.rows.map(({ tool, ...row }) => ({ ...row, tool: redactTool(tool) })) };
    },
  }));
  registry.register(command({
    id: 'undo.target', risk: 'read', input: undoTargetInput, output: z.json(),
    description: 'Preview the latest mutating turn in this chat that undo.apply would revert.\nUse when: Checking which recent changes in the current chat have an inverse, lack one, are skipped, or failed a stale-state check before calling undo.apply.\nDon\'t use when: Actually applying the undo — use undo.apply instead; undoing an automatically learned memory — use learning.undo instead.\nArguments: None (empty object {}).\nReturns: Object with status ("ready", "empty", or "busy"), turn (string or null), and operations (array of { command, status: "available" | "unavailable" | "stale" | "skipped", reason? }).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if called outside an interactive chat without historyAccess or with extra fields, or UNAVAILABLE if disabled.\nKeywords: preview undo, what can be undone, check last turn changes. Examples: "What would undo revert right now?"; "Check if I can undo what you just changed".',
    apply: (_, caller) => {
      if (!caller.historyAccess) throw new CommandRefusal('INPUT', 'Undo is available in an interactive chat.');
      return registry.undoTarget(caller, caller.historyAccess);
    },
  }));
  const trashes = (caller: C) => caller.historyAccess ? registry.undoTrashes(caller, caller.historyAccess) : [];
  const nothing = z.strictObject({});
  registry.register(command({
    id: 'undo.apply', risk: 'local-reversible', input: nothing, example: {}, output: z.json(),
    // Undoing a create or a duplicate moves the item to Trash, which needs the owner's approval.
    plan: (_, caller) => {
      if (!caller.historyAccess) throw new CommandRefusal('INPUT', 'Undo is available in an interactive chat.');
      const plan = registry.prepareUndo(caller, caller.historyAccess);
      return {
        risk: caller.actor === 'agent' && plan.trashes.length ? 'destructive' : 'local-reversible',
        approval: () => undoTrashReview(plan.trashes.map(({ name }) => name)),
        apply: plan.apply,
      };
    },
    approvalBinding: revisionBinding('1', 'undo.apply', nothing, (_, caller: C) => JSON.stringify(trashes(caller))),
    description: 'Revert the latest mutating turn in this chat by running all available recorded command inverses. If that would move a new item to Trash, it runs after owner approval in chat.\nUse when: The user asks to undo the changes made in the most recent mutating turn of the current chat (preview first with undo.target).\nDon\'t use when: Only previewing what undo would affect — use undo.target instead; restoring a deleted item from Trash — use trash.restore instead; undoing a learned memory — use learning.undo instead.\nArguments: None (empty object {}).\nReturns: Object with turn (string or null), undone (array of reverted command IDs), and skipped (array of { command, status: "unavailable" | "stale" | "skipped", reason }).\nSide effects: Executes recorded inverses for the latest mutating turn in reverse order and removes undone operations from history. Skips commands without an inverse or whose target changed since.\nFails when: Throws CommandRefusal with code INPUT if called outside an interactive chat without historyAccess, BUSY if writes or another undo are in progress, or UNAVAILABLE if disabled.\nKeywords: undo last action, revert changes, roll back turn, undo that. Examples: "Undo what you just did"; "Revert the changes from the last turn".',
  }));
}
