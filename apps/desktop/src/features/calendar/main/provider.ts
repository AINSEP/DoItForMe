import { z } from 'zod';
import { googleEvent, type GoogleAccess } from '../contracts/index.ts';

export type ProviderCall = (name: string, args: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>;
export type CalendarProvider = {
  access: () => { level: GoogleAccess; binding: unknown; canCreate: boolean; canUpdate: boolean };
  restore: (signal: AbortSignal) => Promise<void>;
  call: ProviderCall;
  propose: (args: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>;
};

export const listTool = 'calendar.list_events';
export const createTool = 'calendar.create_event';
export const updateTool = 'calendar.update_event';

export const providerPage = z.object({
  events: z.array(googleEvent), nextPageToken: z.string().min(1).max(2048).nullable(),
});
export const draftId = z.object({ eventId: z.string().min(1).max(512) });

type ExternalMcp = Pick<import('../../../main/external-mcp.ts').ExternalMcp, 'lookup' | 'refreshGrantedRead' | 'pluginServerId'>;

export function bindCalendarProvider({ mcp, propose }: { mcp: ExternalMcp; propose: CalendarProvider['propose'] }): CalendarProvider {
  const id = mcp.pluginServerId({ pluginId: 'google-calendar', server: 'calendar' });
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
    call: async (name, args, signal) => {
      const current = connection();
      if (!current || !granted(current, name, name === listTool ? 'read' : 'write')) {
        throw new Error('Connect Google Calendar and grant access in Integrations.');
      }
      const reply = await current.session.callTool({ name, arguments: args }, { signal });
      if (reply.isError) {
        const message = z.array(z.object({ type: z.literal('text'), text: z.string() })).safeParse(reply.content);
        throw new Error(message.success ? message.data[0]?.text ?? 'Google Calendar could not complete the request.'
          : 'Google Calendar could not complete the request.');
      }
      return reply.structuredContent;
    },
    propose,
  };
}
