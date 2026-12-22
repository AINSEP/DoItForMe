import { createEvent, freeBusy, listEvents, proposeEvent, SignInRequired, updateEvent } from './calendar.mjs';
import { serve } from './rpc.mjs';

function object(properties, required) {
  return { type: 'object', properties, required, additionalProperties: false };
}

const calendarId = { type: 'string', description: 'Calendar ID or primary.' };
const timeZone = { type: 'string', description: 'IANA zone, for example America/Los_Angeles.' };
const bound = { type: 'string', description: 'RFC 3339 date and time with an explicit UTC offset.' };
const eventTime = { type: 'string', description: 'RFC 3339 with an explicit offset, or YYYY-MM-DD for an all-day event. All-day end dates are exclusive.' };
const timeWindow = { timeMin: bound, timeMax: bound, timeZone };
const text = { title: { type: 'string', maxLength: 160 }, description: { type: 'string', maxLength: 1200 }, location: { type: 'string', maxLength: 240 } };
const changes = { ...text, start: eventTime, end: eventTime, timeZone };
const sendUpdates = { type: 'string', title: 'Notify guests', enum: ['all', 'externalOnly', 'none'], description: 'Which guests Google Calendar should notify.' };
const draftFields = { calendarId, ...changes, attendees: { type: 'array', maxItems: 20, items: { type: 'string', format: 'email', maxLength: 254 } }, sendUpdates };
const read = { readOnlyHint: true };
const write = { readOnlyHint: false, openWorldHint: true, idempotentHint: false };

const tools = {
  'calendar.list_events': {
    description: 'List calendar events overlapping a time window, with expanded recurring instances and a next page token.',
    annotations: read,
    inputSchema: object({ calendarId, ...timeWindow, limit: { type: 'integer', minimum: 1, maximum: 50 },
      pageToken: { type: 'string', maxLength: 2048 } }, ['timeMin', 'timeMax']),
    run: listEvents,
  },
  'calendar.free_busy': {
    description: 'Check busy times for calendars and calculate their common free windows in the requested time zone.',
    annotations: read,
    inputSchema: object({ ...timeWindow, calendarIds: { type: 'array', minItems: 1, maxItems: 10, items: calendarId } },
      ['timeMin', 'timeMax', 'timeZone']),
    run: freeBusy,
  },
  'calendar.propose_event': {
    description: 'Prepare a local event draft and event ID for review. No calendar write or invitation occurs.',
    annotations: read,
    inputSchema: object(draftFields, ['title', 'start', 'end']),
    run: proposeEvent,
  },
  'calendar.create_event': {
    description: 'Create a reviewed event using its draft event ID. Requires a write grant and native approval on every call.',
    annotations: { ...write, destructiveHint: false },
    inputSchema: object({ ...draftFields, eventId: { type: 'string', description: 'The eventId returned by calendar.propose_event.' } },
      ['calendarId', 'eventId', 'title', 'start', 'end', 'sendUpdates']),
    run: createEvent,
  },
  'calendar.update_event': {
    description: 'Edit one existing event, selected by calendar ID, event ID and current ETag, with its current title and start. Requires a write grant and native approval every time.',
    annotations: { ...write, destructiveHint: true },
    inputSchema: object({ calendarId, eventId: { type: 'string' }, etag: { type: 'string', description: 'Exact ETag from the latest event listing.' },
      currentTitle: { type: 'string', title: 'Event being changed', maxLength: 1024, description: 'Exact title from the latest event listing.' },
      currentStart: { type: 'string', title: 'Its current start', description: 'Start from the latest event listing.' },
      ...changes, sendUpdates }, ['calendarId', 'eventId', 'etag', 'currentTitle', 'currentStart', 'sendUpdates']),
    run: updateEvent,
  },
};

function runTool(tool, args, context) {
  const { properties, required } = tool.inputSchema;
  if (!args || typeof args !== 'object' || Array.isArray(args) ||
      !required.every((key) => Object.hasOwn(args, key)) || Object.keys(args).some((key) => !Object.hasOwn(properties, key))) {
    throw new Error('Supply the required calendar arguments from the tool schema.');
  }
  return tool.run(args, context);
}

const validCredential = (value) => typeof value === 'string' && /^[\x21-\x7e]{1,16000}$/u.test(value);
const signIn = () => ({ signInRequired: true, value: null });
const credential = { type: 'string' };
const propose = tools['calendar.propose_event'];

serve({
  'calendar.propose_event': { ...propose, run: (args) => runTool(propose, args) },
  proxy_list: {
    inputSchema: object({ credential }, ['credential']),
    run: ({ credential }) => validCredential(credential)
      ? { value: Object.entries(tools).map(([name, { run, ...tool }]) => ({ name, ...tool })) }
      : signIn(),
  },
  proxy_call: {
    inputSchema: object({ credential, tool: { type: 'string' }, args: { type: 'object' } }, ['credential', 'tool', 'args']),
    run: async ({ credential, tool, args }, signal) => {
      if (!validCredential(credential)) return signIn();
      try {
        if (typeof tool !== 'string' || !Object.hasOwn(tools, tool)) throw new Error('Unknown calendar tool.');
        const result = await runTool(tools[tool], args, { credential, signal });
        const json = JSON.stringify(result, (_, value) => typeof value === 'string' ? value.replaceAll(credential, '[redacted]') : value);
        if (Buffer.byteLength(json) > 12_000) throw new Error('The calendar result is too large. Use a smaller page or time range.');
        return { value: { content: [], structuredContent: JSON.parse(json) } };
      } catch (error) {
        if (error instanceof SignInRequired) return signIn();
        const message = error instanceof Error ? error.message.replaceAll(credential, '[redacted]') : 'The calendar request failed.';
        return { value: { isError: true, content: [{ type: 'text', text: message }], structuredContent: null } };
      }
    },
  },
});
