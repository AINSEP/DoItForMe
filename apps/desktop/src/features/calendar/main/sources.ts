import type { Schedule } from '@difm/scheduler';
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
  const start = Date.parse(range.start);
  const end = Date.parse(range.end);
  return schedules.flatMap(({ id, name, timing, nextRunAt, enabled }) => {
    if (!enabled || timing.kind !== 'once' || nextRunAt === null || !(nextRunAt >= start && nextRunAt < end)) return [];
    return [{ id: 'schedule:' + id + ':' + nextRunAt, source: 'schedule', title: name,
      start: new Date(nextRunAt).toISOString(), allDay: false, scheduleId: id }];
  });
}

export function localEntries(sources: LocalSources, bounds: Bounds) {
  return [...taskEntries(sources.tasks(), bounds), ...scheduleEntries(sources.schedules(), bounds)];
}
