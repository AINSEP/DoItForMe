import { CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { defineCommand, type CommandRegistry } from '@difm/commands';
import { dashboardInput, dashboardPage, dashboardSummary } from '@difm/contracts';
import { bindDashboardSummary, type AdminCaller, type DashboardPorts } from '../core/index.ts';
import { emptyInput } from './input.ts';

export function registerDashboard<C extends AdminCaller>({ registry, navigate, ...ports }: DashboardPorts & {
  registry: Pick<CommandRegistry<C>, 'register'>; navigate: (page: string, caller: C) => unknown;
}) {
  const command = defineCommand<C>();
  const { records } = ports;
  registry.register(command({
    id: 'dashboard.get', input: dashboardInput, output: dashboardSummary, risk: 'read',
    description: 'Read the Dashboard with full counts and up to limit items per section. Critical unread notifications appear first. Use notification.open or notification.read by ID, chat.openPendingApproval by card ID, actionItems.inspect or actionItems.decide for proposals, task.open or task.update for tasks (change fields.due-date to reschedule), calendar.open with date and entry ID for events, schedule.openRun by cursor, dashboard.openSigning by PDF ID, and phone.open by run ID.',
    apply: bindDashboardSummary(ports),
  }));
  registry.register(command({
    id: 'dashboard.open', input: emptyInput, output: z.null(), risk: 'local-reversible',
    description: 'Open the Dashboard with urgent notifications, approvals, due work and the tasks that need the user.',
    apply: (_, caller) => {
      navigate(dashboardPage, caller);
      return null;
    },
  }));
  registry.register(command({
    id: 'dashboard.openSigning', input: z.strictObject({ id: z.uuid() }), output: z.null(), risk: 'local-reversible',
    description: 'Open the signing workspace for an unfinished PDF draft listed by dashboard.get. Use the active PDF signing commands after opening it.',
    apply: ({ id }, caller) => {
      if (!records.canOpenSigning(id)) throw new CommandRefusal('INPUT', 'This signing draft is unavailable.');
      navigate(`pdfs/${id}/sign`, caller);
      return null;
    },
  }));
}
