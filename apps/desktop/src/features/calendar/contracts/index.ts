import { z } from 'zod';

export const calendarChannel = 'difm:calendar:request';
export const calendarChanged = 'difm:calendar:changed';

export const calendarView = z.enum(['month', 'week', 'day', 'list']);
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true }).regex(/T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u);
export const eventTime = z.union([date, timestamp]);

export const span = z.object({ start: eventTime, end: eventTime }).refine(
  ({ start, end }) => start.length === 10 && end.length === 10 ? start < end
    : start.includes('T') && end.includes('T') && Date.parse(start) < Date.parse(end),
  'The end must follow the start. Use two dates or two timestamps with offsets.',
);
const timeZone = z.string().max(80).refine((value) => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; }
  catch { return false; }
});
export const bounds = z.strictObject({ start: timestamp, end: timestamp, timeZone: timeZone.optional() }).refine(
  ({ start, end }) => Date.parse(end) > Date.parse(start) && Date.parse(end) - Date.parse(start) <= 50 * 86_400_000,
  'Provide an increasing calendar range of at most 50 days.',
);
export const visibleRange = z.strictObject({ view: calendarView, date, bounds });
export const openCalendar = z.strictObject({ view: calendarView.optional(), date: date.optional(), id: z.string().min(1).max(1024).optional() })
  .refine((input) => !input.id || input.date, 'Supply the date of the selected Calendar entry.');
export const calendarHash = (date: string, id: string) => '#/calendar?' + new URLSearchParams({ date, event: id });
export function readCalendarHash(hash: string) {
  const [route, query] = hash.split('?', 2);
  if (route !== '#/calendar') return;
  const params = new URLSearchParams(query);
  const day = date.safeParse(params.get('date')).data;
  const id = z.string().min(1).max(1024).safeParse(params.get('event')).data;
  if (day && id) return { date: day, id };
}
export const navigateCalendar = z.strictObject({
  direction: z.enum(['prev', 'next', 'today']).optional(), view: calendarView.optional(), date: date.optional(),
});
export const readCalendar = z.union([
  z.strictObject({ bounds: bounds.optional().describe('RFC 3339 start and exclusive end, with optional timeZone. Omit for the visible range.') }),
  bounds,
]);
export const calendarSelection = z.strictObject({ id: z.string().max(1024).nullable() });
export const calendarPanelTab = z.enum(['events', 'sources']);

const title = z.string().trim().min(1).max(160);
const notifications = z.enum(['none', 'all', 'externalOnly']);
export const createEvent = z.strictObject({
  ...span.shape, title, location: z.string().trim().max(240).optional(), sendUpdates: notifications.default('none'),
})
  .refine((value) => span.safeParse(value).success, 'The end must follow the start. Use two dates or two timestamps with offsets.');
export const updateEvent = z.strictObject({
  ...span.shape, eventId: z.string().min(1).max(512), etag: z.string().min(1).max(512), title: title.optional(),
  sendUpdates: notifications.default('none'),
}).refine((value) => span.safeParse(value).success, 'The end must follow the start. Use two dates or two timestamps with offsets.');
export const moveTask = z.strictObject({ id: z.uuid(), date });
export const empty = z.strictObject({});

export type View = z.infer<typeof calendarView>;
export type Bounds = z.infer<typeof bounds>;
export type VisibleRange = z.infer<typeof visibleRange>;
export type Navigation = z.infer<typeof navigateCalendar>;
export type PanelTab = z.infer<typeof calendarPanelTab>;
export type Span = z.infer<typeof span>;

export const googleEvent = z.object({
  eventId: z.string().min(1).max(512), etag: z.string().min(1).max(512), title: z.string(),
  start: eventTime, end: eventTime, allDay: z.boolean(), location: z.string().optional(),
  status: z.string().optional(),
});
export type GoogleEvent = z.infer<typeof googleEvent>;
export type ScheduleEntry = { id: string; source: 'schedule'; title: string; scheduleId: string; start: string }
  & ({ allDay: false } | { allDay: true; recurrence: 'hourly' | 'dense' });
export type CalendarEntry =
  | { id: string; source: 'task'; title: string; start: string; allDay: boolean; taskId: string }
  | ScheduleEntry
  | (GoogleEvent & { id: string; source: 'google' });

export type GoogleAccess = 'unavailable' | 'read' | 'write';
export type CalendarRead = {
  bounds: Bounds | null; entries: CalendarEntry[]; google: GoogleAccess;
  sync: 'idle' | 'ready' | 'error';
  canCreate: boolean; canUpdate: boolean;
};
export type CalendarContext = {
  range: VisibleRange | null; selected: string | null; tab: PanelTab;
  navigation: (Navigation & { token: string }) | null;
};

export class CalendarRefusal extends Error {
  readonly code: 'CONNECT' | 'RECONNECT' | 'WRITE' | 'READ_ONLY';
  constructor(code: CalendarRefusal['code']) { super(code); this.code = code; }
}

export type CalendarActions = {
  open: [z.input<typeof openCalendar>, void];
  navigate: [Navigation, void];
  range: [VisibleRange & { token?: string }, CalendarRead];
  context: [undefined, CalendarContext];
  read: [z.input<typeof readCalendar>, CalendarRead];
  refresh: [z.input<typeof readCalendar>, CalendarRead];
  select: [z.input<typeof calendarSelection>, void];
  tab: [{ tab: PanelTab }, void];
  create: [z.input<typeof createEvent>, GoogleEvent];
  update: [z.input<typeof updateEvent>, GoogleEvent];
  moveTask: [z.input<typeof moveTask>, unknown];
};
export type CalendarRequest = { [K in keyof CalendarActions]: { action: K; input: CalendarActions[K][0] } }[keyof CalendarActions];
export interface CalendarBridge {
  request: <K extends keyof CalendarActions>(request: { action: K; input: CalendarActions[K][0] }) => Promise<CalendarActions[K][1]>;
  onChanged: (input: { listener: () => void }) => () => void;
}
