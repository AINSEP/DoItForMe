import { nextOccurrence, type Schedule } from '@difm/scheduler';
import { eventTime, type Bounds, type CalendarEntry } from '../contracts/index.ts';

type Task = { id: string; title: string; fields: Record<string, unknown> };
export type LocalSources = { tasks: () => readonly Task[]; schedules: () => readonly Schedule[] };

export function overlaps(event: { start: string; end?: string; allDay: boolean }, range: Bounds) {
  if (event.allDay) {
    return event.start < range.end.slice(0, 10)
      && (event.end ? event.end > range.start.slice(0, 10) : event.start >= range.start.slice(0, 10));
  }
  return Date.parse(event.start) < Date.parse(range.end)
    && (event.end ? Date.parse(event.end) > Date.parse(range.start) : Date.parse(event.start) >= Date.parse(range.start));
}

function taskEntries(tasks: readonly Task[], range: Bounds): CalendarEntry[] {
  return tasks.flatMap(({ id, title, fields }) => {
    const due = eventTime.safeParse(fields['due-date']);
    if (!due.success) return [];
    const event = { id: 'task:' + id, source: 'task' as const, title, start: due.data, allDay: due.data.length === 10, taskId: id };
    return overlaps(event, range) ? [event] : [];
  });
}

function scheduleEntries(schedules: readonly Schedule[], range: Bounds): CalendarEntry[] {
  const entries: CalendarEntry[] = [];
  const start = Date.parse(range.start);
  const end = Date.parse(range.end);
  for (const schedule of schedules) {
    if (!schedule.enabled || schedule.nextRunAt === null) continue;
    const { id, name, timing, timezone, nextRunAt } = schedule;
    // The scheduler supplies occurrence calculation and DST handling, including the persisted next slot.
    let at = nextRunAt;
    try {
      if (timing.kind !== 'once' && at < start) at = nextOccurrence({ timing, timezone, after: start - 1 });
      while (at >= start && at < end) {
        entries.push({ id: 'schedule:' + id + ':' + at, source: 'schedule', title: name,
          start: new Date(at).toISOString(), allDay: false, scheduleId: id });
        if (timing.kind === 'once') break;
        at = nextOccurrence({ timing, timezone, after: at });
      }
    } catch {
      // Legacy invalid schedules must not block the other calendar sources.
    }
  }
  return entries;
}

export function localEntries(sources: LocalSources, bounds: Bounds) {
  return [...taskEntries(sources.tasks(), bounds), ...scheduleEntries(sources.schedules(), bounds)];
}
