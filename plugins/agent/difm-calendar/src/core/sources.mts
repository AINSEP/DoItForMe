import type { Schedule } from '@difm/scheduler';
import { eventTime } from './schemas.mts';
import type { Bounds, CalendarEntry, ScheduleEntry } from '@difm/contracts/calendar';

type Task = { id: string; title: string; fields: Record<string, unknown> };
export type LocalSources = { tasks: () => readonly Task[]; schedules: () => readonly Schedule[]; recurrence: (input: Pick<Schedule, 'timing' | 'timezone'>) => (after: number) => number | undefined; report(error: unknown): void };

export function dayBounds(range: Bounds) {
  if (!range.timeZone) return [range.start.slice(0, 10), range.end.slice(0, 10)] as const;
  const clock = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: range.timeZone });
  return [clock.format(new Date(range.start)), clock.format(new Date(range.end))] as const;
}

export function overlaps(event: { start: string; end?: string; allDay: boolean }, range: Bounds, dates?: ReturnType<typeof dayBounds>) {
  if (event.allDay) {
    const [start, end] = dates ?? dayBounds(range);
    return event.start < end && (event.end ? event.end > start : event.start >= start);
  }
  return Date.parse(event.start) < Date.parse(range.end)
    && (event.end ? Date.parse(event.end) > Date.parse(range.start) : Date.parse(event.start) >= Date.parse(range.start));
}

function taskEntries(tasks: readonly Task[], range: Bounds): CalendarEntry[] {
  let dates: ReturnType<typeof dayBounds> | undefined;
  return tasks.flatMap(({ id, title, fields }) => {
    const due = eventTime.safeParse(fields['due-date']);
    if (!due.success) return [];
    const event = { id: 'task:' + id, source: 'task' as const, title, start: due.data, allDay: due.data.length === 10, taskId: id };
    if (event.allDay) dates ??= dayBounds(range);
    return overlaps(event, range, dates) ? [event] : [];
  });
}

const sixHours = 6 * 60 * 60_000;
const dayMs = 24 * 60 * 60_000;
type Day = { date: string; start: number; end: number };

function visibleDays(range: Bounds): Day[] {
  const from = Date.parse(range.start);
  const to = Date.parse(range.end);
  const offset = Date.parse(range.start.replace(/(?:Z|[+-]\d{2}:\d{2})$/u, 'Z')) - from;
  const clock = range.timeZone && new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: range.timeZone });
  const dateAt = (at: number) => clock ? clock.format(at) : new Date(at + offset).toISOString().slice(0, 10);
  const days: Day[] = [];
  for (let start = from; start < to;) {
    const date = dateAt(start);
    // Find the next local midnight across timezone transitions, within the requested range.
    let sameDay = start;
    let end = Math.min(start + 2 * dayMs, to);
    while (end - sameDay > 1) {
      const mid = Math.floor((sameDay + end) / 2);
      if (dateAt(mid) === date) sameDay = mid;
      else end = mid;
    }
    days.push({ date, start, end });
    start = end;
  }
  return days;
}

function timedSchedule({ id, name }: Schedule, at: number): ScheduleEntry {
  return { id: 'schedule:' + id + ':' + at, source: 'schedule', title: name,
    start: new Date(at).toISOString(), allDay: false, scheduleId: id };
}

function dayOccurrences(nextRun: ReturnType<LocalSources['recurrence']>, day: Day, nextRunAt: number): number[] | undefined {
  const { end } = day;
  const start = Math.max(day.start, nextRunAt);
  const first = nextRun(start - 1);
  if (first === undefined || first >= end) return [];
  const preceding = first - start < sixHours ? nextRun(Math.max(first - sixHours, nextRunAt - 1)) : undefined;
  if (preceding !== undefined && preceding < first) return;

  const entries: number[] = [];
  for (let at: number | undefined = first; at !== undefined && at < end;) {
    const next = nextRun(at);
    if (next !== undefined && next - at < sixHours) return;
    entries.push(at);
    at = next;
  }
  return entries;
}

function scheduleEntries({ schedules, recurrence, report }: LocalSources, range: Bounds): ScheduleEntry[] {
  const start = Date.parse(range.start);
  const end = Date.parse(range.end);
  let days: Day[] | undefined;
  return schedules().flatMap((schedule) => {
    const { enabled, timing, nextRunAt, timezone } = schedule;
    if (!enabled || nextRunAt === null || nextRunAt >= end) return [];
    if (timing.kind === 'once') return nextRunAt >= start && nextRunAt < end ? [timedSchedule(schedule, nextRunAt)] : [];
    try {
      const nextRun = recurrence({ timing, timezone });
      return (days ??= visibleDays(range)).filter((day) => day.end > nextRunAt).flatMap((day): ScheduleEntry[] => {
        const occurrences = dayOccurrences(nextRun, day, nextRunAt);
        if (occurrences) return occurrences.map((at) => timedSchedule(schedule, at));
        return [{ id: 'schedule:' + schedule.id + ':' + day.date, source: 'schedule', title: schedule.name,
          start: day.date, allDay: true, scheduleId: schedule.id, recurrence: timing.kind === 'hourly' ? 'hourly' : 'dense' }];
      });
    } catch (error) {
      report(error);
      // An invalid legacy schedule must not hide entries from the other sources.
      return [];
    }
  }).sort((a, b) => a.start.localeCompare(b.start));
}

export function localEntries(sources: LocalSources, bounds: Bounds) {
  return [...taskEntries(sources.tasks(), bounds), ...scheduleEntries(sources, bounds)];
}
