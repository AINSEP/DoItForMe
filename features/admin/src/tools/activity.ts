import { CommandRefusal } from '@difm/commands';
import { defineCommand, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';
import type { ActivityBridge, ActivityQuery, ActivityRow } from '@difm/contracts';
import { activityListInput, undoTargetInput } from './activity-input.ts';

type HistoryCaller = Caller & { timeZone?: string; historyAccess?: (id: string) => boolean };
type Filters = { since?: string; changesOnly?: boolean };
type ChatRow = Pick<ActivityRow, 'cursor' | 'at' | 'tool' | 'source' | 'risk' | 'approval' | 'outcome'>;
type Ports<C extends HistoryCaller> = {
  registry: Pick<CommandRegistry<C>, 'register' | 'undoTarget' | 'undo'>;
  list: (query: ActivityQuery, filters: Filters) => ReturnType<ActivityBridge['list']>;
  listForChat: (query: ActivityQuery, filters: Filters) => Promise<{ rows: ChatRow[]; next?: number }>;
  redactTool: (name: string) => string;
};

const hour = 3_600_000;

function sinceFor(period: z.output<typeof activityListInput>['period'], timeZone?: string) {
  if (!period) return undefined;
  const now = Date.now();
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

export function registerActivityHistory<C extends HistoryCaller>({ registry, list, listForChat, redactTool }: Ports<C>) {
  const command = defineCommand<C>();
  registry.register(command({
    id: 'activity.list', risk: 'read', input: activityListInput, output: z.json(),
    description: 'List up to 50 recent assistant tool attempts with timestamps, tool names, risks and outcomes. For what changed, pass changesOnly: true and period: "today" or "last-hour". Use next as before for older rows. The audit does not include record titles or tool arguments.',
    example: { changesOnly: true, period: 'today' },
    apply: async ({ period, changesOnly, ...query }, caller) => {
      const filters = { since: sinceFor(period, caller.timeZone), changesOnly };
      if (caller.actor === 'user') return list(query, filters);
      if (!caller.historyAccess) throw new CommandRefusal('INPUT', 'Activity is available in an interactive chat.');
      const page = await listForChat(query, filters);
      return { ...page, rows: page.rows.map(({ tool, ...row }) => ({ ...row, tool: redactTool(tool) })) };
    },
  }));
  registry.register(command({
    id: 'undo.target', risk: 'read', input: undoTargetInput, output: z.json(),
    description: 'Preview the latest mutating turn in this chat that undo would target. Reports which commands have an inverse, lack one, are skipped, or previously failed a stale-state check. Use undo.apply to apply available inverses when asked.',
    apply: (_, caller) => {
      if (!caller.historyAccess) throw new CommandRefusal('INPUT', 'Undo is available in an interactive chat.');
      return registry.undoTarget(caller, caller.historyAccess);
    },
  }));
  registry.register(command({
    id: 'undo.apply', risk: 'local-reversible', input: z.strictObject({}), example: {}, output: z.json(),
    description: 'Apply available inverses from the latest mutating turn in this chat. Preview with undo.target.',
    apply: (_, caller) => {
      if (!caller.historyAccess) throw new CommandRefusal('INPUT', 'Undo is available in an interactive chat.');
      return registry.undo(caller, caller.historyAccess);
    },
  }));
}
