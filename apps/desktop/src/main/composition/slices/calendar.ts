import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { StaleInverseError } from '@difm/commands';
import { recurrence } from '@difm/scheduler';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
import { createToolActivity } from '@difm/admin/adapters';
import { z } from 'zod';
import { bindCalendarSync } from '../bridges/google-calendar.ts';
import { calendarChannel, calendarChanged, CalendarRefusal, type Bounds, type CalendarRead, type LocalEvent } from '@difm/contracts/calendar';
import { command, userCall, type CommandCaller, type DesktopCommands } from '../../commands/service.ts';
import { sqliteClient } from '../../sqlite-client.ts';
import type { ServicePorts } from '../ports.ts';
import type { createDesktopIntegrations } from '../integrations.ts';
import type { createDesktopSchedules } from '../../scheduler-wiring.ts';

export type CalendarBinding = {
  read(bounds: Bounds | null): CalendarRead;
  findEvent(id: string): LocalEvent | undefined;
  close(): Promise<void>;
};

type Host = {
  ports: ServicePorts; assertSender: (input: { event: import('electron').IpcMainInvokeEvent }) => void; commands: DesktopCommands;
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; schedules: ReturnType<typeof createDesktopSchedules>;
};
const request = z.strictObject({ action: z.enum([
  'open', 'navigate', 'range', 'context', 'read', 'refresh', 'select', 'tab', 'create', 'update', 'delete', 'moveTask',
  'connect', 'connectAdvanced', 'disconnect', 'cancelConnect', 'setApproval', 'approveSync', 'status',
]), input: z.unknown().optional() });

function pluginPorts({ ports, commands, integrations, schedules }: Host) {
  const { db, file, trash, tasks } = integrations;
  const report = ports.diagnostics?.record ?? (() => {});
  const activity = createToolActivity(db);
  return {
    db, trash, command, report, refuse: (code: CalendarRefusal['code']) => new CalendarRefusal(code), registry: commands.registry, stale: () => new StaleInverseError(),
    local: { tasks: () => tasks.list({}), schedules: schedules.list, recurrence,
      report: (error: unknown) => { report({ operation: 'calendar.schedule_occurrences', error }); } },
    changed: () => ports.publishChange({ channel: calendarChanged }),
    show: (href: string | undefined, caller: CommandCaller) => {
      const page = (href ?? '#/calendar').slice(2);
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
    },
    conflict: (input: { loser: 'local' | 'remote' }) => {
      const id = activity.begin({ runId: 'calendar-sync', principal: 'desktop-operator', agent: 'calendar-sync',
        tool: 'calendar.sync.conflict.' + input.loser + '_lost', source: 'command', input });
      activity.risk(id, 'write');
      activity.finish(id, 'completed', 0);
    },
    migrate: async ({ id, ddl }: { id: string; ddl: string }) => {
      await migrate({ kernel: sqliteKernel({ source: sqliteClient({ db, file }) }), ledgerTable: 'difm_calendar_migrations', steps: [
        { id, checksum: sourceChecksum({ text: ddl }), up: (kernel) => executeDdl({ kernel, ddl }) },
      ] }, { appName: 'DIFM Calendar', atomicity: 'batch', historyCheck: 'ordered-prefix' });
    },
  };
}

export async function bindCalendar(host: Host): Promise<CalendarBinding | undefined> {
  const { ports, commands, integrations, assertSender } = host;
  const entry = path.join(ports.bundledDir, 'difm-calendar', 'index.mjs');
  if (!existsSync(entry)) return;
  const input = { ...pluginPorts(host), ...await bindCalendarSync(ports, integrations.db) };
  try {
    const plugin = await import(pathToFileURL(entry).href) as { mountCalendar(ports: typeof input): Promise<CalendarBinding> };
    const calendar = await plugin.mountCalendar(input);
    ports.ipcMain.handle(calendarChannel, (event, raw: unknown) => {
      assertSender({ event });
      const { action, input } = request.parse(raw);
      return commands.registry.invoke('calendar.' + action, input ?? {}, userCall());
    });
    return calendar;
  } catch (error) {
    input.report({ operation: 'calendar.load_plugin', error });
  }
}
