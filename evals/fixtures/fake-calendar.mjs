// An in-process Google API substitute for browser hand-checks and real-engine calendar evals.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createEvent, listEvents, proposeEvent, updateEvent } from '../../plugins/agent/google-calendar/calendar.mjs';

const stateFile = (dataDir) => path.join(dataDir, 'fake-calendar.json');
const dateValue = (value) => value?.dateTime ?? value?.date;
const ifMatch = (headers) => new Headers(headers).get('If-Match');

export function readFakeCalendar(dataDir) {
  try { return JSON.parse(readFileSync(stateFile(dataDir), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return { events: [] }; throw error; }
}

function persist(dataDir, state) {
  const file = stateFile(dataDir);
  writeFileSync(file + '.tmp', JSON.stringify(state));
  renameSync(file + '.tmp', file);
}

export function editFakeCalendar(dataDir, { id, title, start, end, description, location, cancelled = false }) {
  const state = readFakeCalendar(dataDir);
  const previous = state.events.find((event) => event.id === id);
  const date = (value) => value.length === 10 ? { date: value } : { dateTime: value };
  const revision = previous ? Number(previous.etag.slice(1, -1)) + 1 : 1;
  const event = { ...previous, id, summary: title ?? previous?.summary, etag: JSON.stringify(String(revision)),
    status: cancelled ? 'cancelled' : 'confirmed', ...(description !== undefined && { description }), ...(location !== undefined && { location }), ...(start && { start: date(start) }), ...(end && { end: date(end) }) };
  state.events = state.events.filter((item) => item.id !== id).concat(event);
  persist(dataDir, state);
}

function list(url, state) {
  const offset = Number(url.searchParams.get('pageToken') ?? 0);
  const start = url.searchParams.get('timeMin');
  const end = url.searchParams.get('timeMax');
  if (offset > 0 && state.failLaterPage) return new Response(null, { status: 500 });
  const items = state.events.filter((event) => {
    const allDay = Boolean(event.start.date);
    return allDay ? dateValue(event.start) < end.slice(0, 10) && dateValue(event.end) > start.slice(0, 10)
      : Date.parse(dateValue(event.start)) < Date.parse(end) && Date.parse(dateValue(event.end)) > Date.parse(start);
  }).toSorted((left, right) => dateValue(left.start).localeCompare(dateValue(right.start)));
  // Return one per page to exercise pagination on a small fixture.
  return Response.json({ items: items.slice(offset, offset + 1), nextPageToken: offset + 1 < items.length ? String(offset + 1) : undefined });
}

export function createFakeCalendar(dataDir) {
  const binding = {};
  const fetch = async (url, { method, headers, body, signal }) => {
    signal.throwIfAborted();
    const state = readFakeCalendar(dataDir);
    if (method === 'GET') return list(url, state);
    const draft = JSON.parse(body);
    const id = method === 'POST' ? draft.id : decodeURIComponent(url.pathname.split('/').at(-1));
    const previous = state.events.find((event) => event.id === id);
    if (method === 'PATCH' && (!previous || ifMatch(headers) !== previous.etag)) return new Response(null, { status: 412 });
    if (method === 'POST' && previous) return new Response(null, { status: 409 });
    editFakeCalendar(dataDir, { id, title: draft.summary, start: dateValue(draft.start), end: dateValue(draft.end), description: draft.description, location: draft.location });
    return Response.json(readFakeCalendar(dataDir).events.find((event) => event.id === id));
  };
  const tools = { 'calendar.list_events': listEvents, 'calendar.create_event': createEvent, 'calendar.update_event': updateEvent };
  return {
    access: () => ({ level: 'write', binding, canCreate: true, canUpdate: true }),
    restore: async (signal) => signal.throwIfAborted(),
    propose: async (args) => proposeEvent(args),
    call: async (name, args, signal) => tools[name](args, { fetch, signal, credential: 'fixture-only' }),
  };
}
