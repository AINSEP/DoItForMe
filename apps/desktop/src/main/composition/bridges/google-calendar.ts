import { z } from 'zod';
import type { CalendarProvider } from '@difm/contracts';

export const googleCalendarPlugin = 'google-calendar';
export const proposeCalendarEvent = 'calendar.propose_event';
const listTool = 'calendar.list_events';
const createTool = 'calendar.create_event';
const updateTool = 'calendar.update_event';
const tools = { list: listTool, create: createTool, update: updateTool } as const;

type ExternalMcp = Pick<import('../../external-mcp.ts').ExternalMcp, 'lookup' | 'refreshGrantedRead' | 'pluginServerId'>;

export function bindCalendarProvider({ mcp, propose }: { mcp: ExternalMcp; propose: CalendarProvider<AbortSignal>['propose'] }): CalendarProvider<AbortSignal> {
  const id = mcp.pluginServerId({ pluginId: googleCalendarPlugin, server: 'calendar' });
  const connection = () => mcp.lookup({ id });
  const granted = (current: NonNullable<ReturnType<typeof connection>>, name: string, grant: 'read' | 'write') =>
    current.tools.some((tool) => tool.name === name && current.grantFor(tool) === grant
      && (grant === 'write' || tool.annotations?.readOnlyHint === true));
  return {
    access: () => {
      const current = connection();
      if (!current || !granted(current, listTool, 'read')) return { level: 'unavailable', binding: null, canCreate: false, canUpdate: false };
      const canCreate = granted(current, createTool, 'write');
      const canUpdate = granted(current, updateTool, 'write');
      return { level: canCreate || canUpdate ? 'write' : 'read', binding: current.session, canCreate, canUpdate };
    },
    restore: (signal) => mcp.refreshGrantedRead({ id, name: listTool, explicit: true, signal }),
    call: async (operation, args, signal) => {
      const name = tools[operation];
      const current = connection();
      if (!current || !granted(current, name, name === listTool ? 'read' : 'write')) {
        throw new Error('Connect Google Calendar and grant access in Integrations.');
      }
      const reply = await current.session.callTool({ name, arguments: { ...args, calendarId: 'primary' } }, { signal });
      if (reply.isError) {
        const message = z.array(z.object({ type: z.literal('text'), text: z.string() })).safeParse(reply.content);
        throw new Error(message.success ? message.data[0]?.text ?? 'Google Calendar could not complete the request.'
          : 'Google Calendar could not complete the request.');
      }
      return reply.structuredContent;
    },
    propose: (args, signal) => propose({ ...args, calendarId: 'primary' }, signal),
  };
}
