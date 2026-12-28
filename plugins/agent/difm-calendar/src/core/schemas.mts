import { z } from 'zod';

export const calendarView = z.enum(['month', 'week', 'day', 'list']);
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true }).regex(/T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u);
export const eventTime = z.union([date, timestamp]);

export const span = z.object({ start: eventTime, end: eventTime }).refine(
  ({ start, end }) => start.length === 10 && end.length === 10 ? start < end
    : start.includes('T') && end.includes('T') && Date.parse(start) < Date.parse(end),
  'The end must follow the start. Use two dates or two timestamps with offsets.',
);
/** Jini takes a UTC offset only as `+02:00`. `+0200` and `+02` name the same zone, so they are written that way. */
export const longOffset = (zone: string) => /^[+-]\d\d(?:\d\d)?$/u.test(zone)
  ? new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone : zone;
const timeZone = z.string().max(80).refine((value) => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; }
  catch (error) { if (error instanceof RangeError) return false; throw error; }
}).overwrite((value) => {
  try { return longOffset(value); }
  catch (error) { if (error instanceof RangeError) return value; throw error; }
});
export const bounds = z.strictObject({ start: timestamp, end: timestamp, timeZone: timeZone.optional() }).refine(
  ({ start, end }) => Date.parse(end) > Date.parse(start) && Date.parse(end) - Date.parse(start) <= 50 * 86_400_000,
  'Provide an increasing calendar range of at most 50 days.',
);
export const visibleRange = z.strictObject({ view: calendarView, date, bounds });
export const openCalendar = z.strictObject({ view: calendarView.optional(), date: date.optional(), id: z.string().min(1).max(1024).optional() })
  .refine((input) => !input.id || input.date, 'Supply the date of the selected Calendar entry.');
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
export const sourceVisibility = z.strictObject({ source: z.enum(['task', 'event', 'schedule']), visible: z.boolean() });

const title = z.string().trim().min(1).max(160);
const fields = {
  title, location: z.string().trim().max(1024).optional(), notes: z.string().max(8192).optional(),
  timeZone: timeZone.optional(),
};
const wallTime = z.iso.datetime({ local: true }).regex(/T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/u);
const writeTime = z.union([eventTime, wallTime]).describe('YYYY-MM-DD (all-day), a local date and time, or a timestamp with an explicit offset.');
export const createEvent = z.strictObject({
  ...fields, start: writeTime, end: writeTime.optional().describe('Exclusive end. Defaults to one hour for timed events or one day for all-day events.'),
});
export const eventTarget = z.strictObject({ eventId: z.string().min(1).max(512), etag: z.string().min(1).max(512) });
export const updateEvent = eventTarget.extend({
  ...fields, title: title.optional(),
  start: writeTime.optional().describe('Supply only start to move the event without changing its duration.'),
  end: writeTime.optional().describe('Supply both start and end to change between timed and all-day.'),
});
export const moveTask = z.strictObject({ id: z.uuid(), date });
export const empty = z.strictObject({});

export const localEvent = z.object({
  eventId: z.string(), etag: z.string(), title: z.string(), start: eventTime, end: eventTime, allDay: z.boolean(),
  location: z.string().optional(), notes: z.string().optional(), timeZone: z.string().optional(),
});
