// An in-process Google API substitute for browser hand-checks and real-engine calendar evals.

// The production Google protocol adapter receives a fake token and fetch.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { googleSyncProvider } from '../../plugins/agent/google-calendar/sync.mjs';

const stateFile = (dataDir) => path.join(dataDir, 'fake-calendar.json');
const dateValue = (value) => value?.dateTime ?? value?.date;
const ifMatch = (headers) => new Headers(headers).get('If-Match');

export function readFakeCalendar(dataDir) {
  try { return JSON.parse(readFileSync(stateFile(dataDir), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return { events: [], revision: 0 }; throw error; }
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
  const revision = state.revision = (state.revision ?? 0) + 1;
  const event = { ...previous, id, summary: title ?? previous?.summary, etag: JSON.stringify(String(revision)), revision,
    updated: new Date().toISOString(), status: cancelled ? 'cancelled' : 'confirmed',
    ...(description !== undefined && { description }), ...(location !== undefined && { location }),
    ...(start && { start: date(start) }), ...(end && { end: date(end) }) };
  state.events = state.events.filter((item) => item.id !== id).concat(event);
  persist(dataDir, state);
  return event;
}

function list(url, state) {
  const offset = Number(url.searchParams.get('pageToken') ?? 0);
  const cursor = url.searchParams.get('syncToken');
  const items = state.events.filter((event) => cursor === null || event.revision > Number(cursor))
    .toSorted((left, right) => left.revision - right.revision);
  if (offset > 0 && state.failLaterPage) return new Response(null, { status: 500 });
  // Return one per page to exercise pagination on a small fixture.
  return Response.json({ items: items.slice(offset, offset + 1),
    ...(offset + 1 < items.length ? { nextPageToken: String(offset + 1) } : { nextSyncToken: String(state.revision ?? 0) }) });
}

export function createFakeCalendar(dataDir) {
  let connected = true;
  const fetch = async (input, { method = 'GET', headers, body, signal }) => {
    signal.throwIfAborted();
    const url = new URL(input);
    const state = readFakeCalendar(dataDir);
    const listRequest = url.pathname.endsWith('/events');
    const draft = body ? JSON.parse(body) : {};
    const id = method === 'POST' ? draft.id : decodeURIComponent(url.pathname.split('/').at(-1));
    const previous = state.events.find((event) => event.id === id);
    if (method === 'GET') return listRequest ? list(url, state) : previous ? Response.json(previous) : new Response(null, { status: 404 });
    if (method === 'POST' && previous) return new Response(null, { status: 409 });
    if (method !== 'POST' && (!previous || previous.status === 'cancelled')) return new Response(null, { status: 404 });
    if (method !== 'POST' && ifMatch(headers) !== previous.etag) return new Response(null, { status: 412 });
    const event = editFakeCalendar(dataDir, { id, title: draft.summary, start: dateValue(draft.start), end: dateValue(draft.end),
      description: draft.description, location: draft.location, cancelled: method === 'DELETE' });
    return method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json(event);
  };
  return {
    calendarProvider: googleSyncProvider({ auth: { getGoogleToken: async () => connected ? 'fixture' : null }, fetch }),
    calendarConnection: { status: () => connected ? 'connected' : 'disconnected',
      connect: async () => { connected = true; }, disconnect: async () => { connected = false; } },
  };
}
