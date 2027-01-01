import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { StaleInverseError } from '@difm/commands';
import { recurrence } from '@difm/scheduler';
import { z } from 'zod';
import { calendarChannel, calendarChanged, CalendarRefusal, type Bounds, type CalendarRead, type LocalEvent } from '@difm/contracts/calendar';
import { command, userCall, type CommandCaller, type DesktopCommands } from '../../commands/service.ts';
import { sqliteClient } from '../../sqlite-client.ts';
import type { ServicePorts } from '../ports.ts';
import type { createDesktopIntegrations } from '../integrations.ts';
import type { createDesktopSchedules } from '../../scheduler-wiring.ts';
import type { CalendarTurnRouting } from '../turn-guidance.ts';
import { assistantCalendarCommand } from '../bridges/assistant-tasks.ts';

export type CalendarBinding = {
  read(bounds: Bounds | null): CalendarRead;
  findEvent(id: string): LocalEvent | undefined;
};

type Host = {
  ports: ServicePorts; assertSender: (input: { event: import('electron').IpcMainInvokeEvent }) => void; commands: DesktopCommands;
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; schedules: ReturnType<typeof createDesktopSchedules>;
};
const request = z.strictObject({ action: z.enum([
  'open', 'navigate', 'range', 'context', 'read', 'refresh', 'select', 'tab', 'visibility', 'create', 'update', 'delete', 'moveTask',
]), input: z.unknown().optional() });

function pluginPorts({ ports, commands, integrations, schedules }: Host) {
  const { db, file, trash, tasks } = integrations;
  const report = ports.diagnostics?.record ?? (() => {});
  return {
    db, trash, command: assistantCalendarCommand(command, tasks), report, refuse: (code: CalendarRefusal['code']) => new CalendarRefusal(code), registry: commands.registry, stale: () => new StaleInverseError(),
    local: { tasks: () => tasks.list({}), schedules: schedules.list, recurrence,
      report: (error: unknown) => { report({ operation: 'calendar.schedule_occurrences', error }); } },
    changed: () => ports.publishChange({ channel: calendarChanged }),
    show: (href: string | undefined, caller: CommandCaller) => {
      const page = (href ?? '/calendar').slice(1);
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
    },
    client: sqliteClient({ db, file }),
  };
}

function serve({ ports, assertSender }: Host, handle: (action: z.infer<typeof request>['action'], input: unknown) => unknown) {
  ports.ipcMain.handle(calendarChannel, (event, raw: unknown) => {
    assertSender({ event });
    const { action, input } = request.parse(raw);
    return handle(action, input);
  });
}

export async function bindCalendar(host: Host): Promise<{ binding?: CalendarBinding; routing?: CalendarTurnRouting }> {
  const { ports, commands } = host;
  const entry = path.join(ports.bundledDir, 'difm-calendar', 'index.mjs');
  if (!existsSync(entry)) return {};
  const input = pluginPorts(host);
  let routing: CalendarTurnRouting | undefined;
  try {
    const plugin = await import(pathToFileURL(entry).href) as {
      calendarTurnRouting: CalendarTurnRouting; mountCalendar(ports: typeof input): Promise<CalendarBinding>;
    };
    routing = plugin.calendarTurnRouting;
    const calendar = await plugin.mountCalendar(input);
    serve(host, (action, input) => commands.registry.invoke('calendar.' + action, input ?? {}, userCall()));
    return { binding: calendar, routing };
  } catch (error) {
    input.report({ operation: 'calendar.load_plugin', error });
    if (!(error instanceof Error) || error.name !== 'CalendarCarryError') return { routing };
    // The page and the assistant both learn why the Calendar stayed closed.
    serve(host, () => { throw error; });
    return { routing: { turn: error.message, time: routing?.time ?? (() => ''), move: error.message } };
  }
}
