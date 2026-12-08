import type { CalendarRefusal, Span } from '@difm/contracts/calendar';
import { eventTime, span } from './schemas.mts';

const hour = 3_600_000;
const day = 24 * hour;
const dateOnly = (value: string) => value.length === 10;
type Refuse = (code: CalendarRefusal['code']) => Error;

function offsetAt(clock: Intl.DateTimeFormat, at: number) {
  const name = clock.formatToParts(at).find(({ type }) => type === 'timeZoneName')?.value;
  const offset = /^GMT([+-])(\d\d):(\d\d)(?::(\d\d))?$/u.exec(name ?? '');
  if (!offset) return 0; // The UTC offset is formatted as GMT.
  return (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * hour + Number(offset[3]) * 60_000 + Number(offset[4] ?? 0) * 1_000);
}

function resolveTime(value: string, timeZone: string, refuse: Refuse) {
  if (eventTime.safeParse(value).success) return value; // Dates and explicit offsets are authoritative.
  const wall = Date.parse(value + 'Z');
  const clock = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
  // Try the offsets on both sides of a transition, then verify each candidate at its instant.
  const offsets = new Set([wall - day, wall, wall + day].map((at) => offsetAt(clock, at)));
  const matches = [...offsets].map((offset) => wall - offset).filter((at) => at + offsetAt(clock, at) === wall);
  if (!matches.length) throw refuse('TIME_GAP');
  const [instant] = matches;
  if (matches.length > 1 || instant === undefined) throw refuse('TIME_AMBIGUOUS');
  return new Date(instant).toISOString();
}

function shiftedEnd(start: string, previous: Span | undefined, refuse: Refuse) {
  const allDay = dateOnly(start);
  if (previous && allDay !== dateOnly(previous.start)) throw refuse('INVALID_SPAN');
  const duration = previous ? Date.parse(previous.end) - Date.parse(previous.start) : allDay ? day : hour;
  const end = new Date(Date.parse(start) + duration).toISOString();
  return allDay ? end.split('T', 1)[0] : end;
}

export function eventTiming(changes: Partial<Span>, timeZone: string, refuse: Refuse, previous?: Span) {
  const start = changes.start ? resolveTime(changes.start, timeZone, refuse) : previous?.start;
  if (!start) throw refuse('INVALID_SPAN');
  const end = changes.end ? resolveTime(changes.end, timeZone, refuse)
    : changes.start ? shiftedEnd(start, previous, refuse) : previous?.end;
  const result = span.safeParse({ start, end });
  if (!result.success) throw refuse('INVALID_SPAN');
  return { ...result.data, allDay: dateOnly(start), timeZone };
}
