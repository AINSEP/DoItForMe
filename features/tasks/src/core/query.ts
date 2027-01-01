import type { Task, TaskQuery } from '@difm/contracts';
import { taskReadiness } from './readiness.ts';
import { z } from 'zod';

export const dueDay = z.iso.date();
export const dueTime = z.iso.datetime({ offset: true, local: true });

type Filter = Pick<TaskQuery, 'status' | 'query' | 'due' | 'sort' | 'limit' | 'offset' | 'readiness'>;
const closedStatuses = new Set<Task['status']>(['done', 'skipped', 'submitted']);

function localDay(now: Date, timeZone: string | undefined) {
  const parts = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(now);
  return ['year', 'month', 'day'].map((name) => parts.find(({ type }) => type === name)!.value).join('-');
}

function addDays(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function dueRange(due: NonNullable<Filter['due']>, now: () => number, timeZone: string | undefined) {
  if (typeof due === 'object') return due;
  if (/^\d/u.test(due)) return { from: due, to: due };
  const today = localDay(new Date(now()), timeZone);
  if (due === 'today') return { from: today, to: today };
  if (due === 'tomorrow') {
    const tomorrow = addDays(today, 1);
    return { from: tomorrow, to: tomorrow };
  }
  if (due === 'overdue') return { from: '', to: addDays(today, -1) };
  if (due === 'next-7-days') return { from: today, to: addDays(today, 6) };
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = addDays(today, -((weekday + 6) % 7) + (due === 'next-week' ? 7 : 0));
  return { from: monday, to: addDays(monday, 6) };
}

export function deadline(row: Task, timeZone: string | undefined) {
  const due = row.fields['due-date'];
  if (!due || dueDay.safeParse(due).success) return due || undefined;
  if (!dueTime.safeParse(due).success) return undefined;
  if (/(?:Z|[+-]\d{2}:\d{2})$/u.test(due)) return localDay(new Date(due), timeZone);
  return due.slice(0, 10);
}

function matchesDeadline(row: Task, due: Filter['due'], range: { from: string; to: string } | undefined, timeZone?: string) {
  if (!due) return true;
  const date = deadline(row, timeZone);
  if (due === 'none') return !date;
  return !range || Boolean(date && date >= range.from && date <= range.to);
}

const matchesText = (row: Task, wanted: string) =>
  [row.title, row.fields['notes'] ?? ''].some((text) => text.toLocaleLowerCase().includes(wanted));

function matchingPage(rows: Task[], { status, query, due, sort, limit, readiness, offset = 0 }: Filter, range?: { from: string; to: string }, timeZone?: string) {
  const wanted = query?.toLocaleLowerCase();
  const matching = rows.filter((row) => {
    if (status === 'open' && closedStatuses.has(row.status)) return false;
    if (wanted && !matchesText(row, wanted)) return false;
    if (readiness && taskReadiness(row).ready !== (readiness === 'ready')) return false;
    return matchesDeadline(row, due, range, timeZone);
  });
  if (sort === 'title') matching.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'due' || sort === 'due-asc' || sort === 'due-desc') {
    const dates = new Map(matching.map((row) => [row, deadline(row, timeZone)] as const));
    matching.sort((a, b) => {
      const first = dates.get(a);
      const second = dates.get(b);
      if (!first || !second) return Number(!first) - Number(!second);
      return sort === 'due-desc' ? second.localeCompare(first) : first.localeCompare(second);
    });
  }
  return { rows: matching.slice(offset, limit === undefined ? undefined : offset + limit), total: matching.length };
}

export function filterTaskPage(rows: Task[], input: Filter, { now, timeZone }: { now: () => number; timeZone?: string }) {
  const range = input.due && input.due !== 'none' ? dueRange(input.due, now, timeZone) : undefined;
  return matchingPage(rows, input, range, timeZone);
}

export function filterTasks(rows: Task[], input: Omit<Filter, 'due'>) {
  return matchingPage(rows, input).rows;
}
