import { bindCalendarProvider, googleCalendarPlugin, proposeCalendarEvent } from '../bridges/google-calendar.ts';
import { registerCalendar } from '../../../features/calendar/main/index.ts';
import { calendarChanged } from '../../../features/calendar/contracts/index.ts';
import { userCall, type DesktopCommands } from '../../commands/service.ts';
import { bindPluginToolRead } from '../../plugins/invoke-tool.ts';
import { isInteractiveChat } from '../../commands/mcp.ts';
import { createDesktopSchedules } from '../../scheduler-wiring.ts';
import type { ServicePorts } from '../ports.ts';
import type { createDesktopIntegrations } from '../integrations.ts';

export function bindCalendar({ ports, assertSender, commands, integrations, schedules, pluginTools }: {
  ports: ServicePorts; assertSender: Parameters<typeof registerCalendar>[0]['assertSender']; commands: DesktopCommands;
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>;
  schedules: ReturnType<typeof createDesktopSchedules>; pluginTools: Parameters<typeof bindPluginToolRead>[0];
}) {
  const { mcp, tasks } = integrations;
  const propose = bindPluginToolRead(pluginTools);
  return registerCalendar({ registry: commands.registry, ipcMain: ports.ipcMain, assertSender, user: userCall,
    report: ports.diagnostics?.record,
    show: (href, caller) => {
      const page = (href ?? '#/calendar').slice(2);
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
    },
    changed: () => ports.publishChange({ channel: calendarChanged }),
    local: { tasks: () => tasks.list({}), schedules: schedules.list },
    // Generic integration writes remain read-only for task plugins. The typed Calendar command
    // can propose this one reviewed event only in an interactive chat with its own approval card.
    mayWrite: (caller) => caller.actor === 'user' || (isInteractiveChat(caller.chatScope ?? null) && Boolean(caller.chatScope?.approveInChat)),
    provider: ports.calendarProvider ?? bindCalendarProvider({ mcp,
      propose: (args, signal) => propose({ id: googleCalendarPlugin, tool: proposeCalendarEvent, arguments: args }, signal),
    }),
  });
}
