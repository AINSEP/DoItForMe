import { CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { defineCommand, type CommandRegistry } from '@difm/commands';
import { dashboardInput, dashboardPage, dashboardSummary } from '@difm/contracts';
import { bindDashboardSummary, type AdminCaller, type DashboardPorts } from '../core/index.ts';
import { emptyInput } from './input.ts';

export function registerDashboard<C extends AdminCaller>({ registry, navigate, now, ...ports }: DashboardPorts & {
  now: () => number;
  registry: Pick<CommandRegistry<C>, 'register'>; navigate: (page: string, caller: C) => unknown;
}) {
  const command = defineCommand<C>();
  const { records } = ports;
  registry.register(command({
    id: 'dashboard.get', input: dashboardInput, output: dashboardSummary, risk: 'read',
    description: 'Read the Dashboard summary with counts and top items across notifications, approvals (including learned items waiting for review), overdue/due-today tasks, calendar, schedules, PDF signing, and inbox.\nUse when: Giving the user a daily briefing, checking urgent items needing attention, or getting IDs to act on via notification.open, chat.openPendingApproval, actionItems.inspect, task.open, task.update, calendar.open, schedule.openRun, dashboard.openSigning, or phone.open.\nDon\'t use when: Navigating the app UI to the Dashboard page — use dashboard.open instead; listing the full notification inbox — use notification.inbox instead.\nArguments: Optional limit (integer 1-20; defaults to 5 items per section).\nReturns: DashboardSummary with date, timeZone, notifications ({ count, critical, high, items }), approvals ({ count, chat, actionItems, learned, items }; a learned row gives only the id to read with learning.get), todos ({ overdue, dueToday }), calendar ({ count, events, tasks, sync, items }), schedules, signing, and inbox ({ count, tasks, phone, items }).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if limit is outside 1-20 or extra keys are passed, or UNAVAILABLE if disabled.\nKeywords: dashboard summary, daily overview, what needs attention, overdue and approvals. Examples: "What needs my attention today?"; "Give me a quick overview of my dashboard".',
    apply: bindDashboardSummary(ports, now),
  }));
  registry.register(command({
    id: 'dashboard.open', input: emptyInput, output: z.null(), risk: 'local-reversible',
    description: 'Open the Dashboard page in the app window.\nUse when: The user asks to navigate to or view the Dashboard screen.\nDon\'t use when: Reading the Dashboard data to summarize it in chat — use dashboard.get instead; opening an unsigned PDF draft — use dashboard.openSigning instead.\nArguments: None (empty object {}).\nReturns: null.\nSide effects: Navigates the desktop workspace view to the Dashboard page. Does not modify any tasks, notifications, or approvals.\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: open dashboard, go to home, show dashboard page. Examples: "Take me to the Dashboard"; "Open my main dashboard view".',
    apply: (_, caller) => {
      navigate(dashboardPage, caller);
      return null;
    },
  }));
  registry.register(command({
    id: 'dashboard.openSigning', input: z.strictObject({ id: z.uuid() }), output: z.null(), risk: 'local-reversible',
    description: 'Open the PDF signing workspace for an unfinished PDF signing draft.\nUse when: Navigating to an unsigned PDF draft listed in dashboard.get (signing.items) so the user or active PDF signing commands can continue signing.\nDon\'t use when: Opening the main Dashboard page — use dashboard.open instead; reading which PDFs need signing — use dashboard.get instead.\nArguments: id (required PDF UUID from dashboard.get signing.items).\nReturns: null.\nSide effects: Navigates the workspace to pdfs/<id>/sign. Does not apply signatures or modify the PDF.\nFails when: Throws CommandRefusal with code INPUT if id is not a valid UUID or the signing draft is unavailable, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: open pdf signing, continue signing draft, unsigned pdf, sign document. Examples: "Open that unfinished PDF I need to sign"; "Take me to the signing page for that document".',
    apply: ({ id }, caller) => {
      if (!records.canOpenSigning(id)) throw new CommandRefusal('INPUT', 'This signing draft is unavailable.');
      navigate(`pdfs/${id}/sign`, caller);
      return null;
    },
  }));
}
