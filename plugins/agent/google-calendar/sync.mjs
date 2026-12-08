import { bindGoogleAuth } from './google-auth.mjs';

export const scopes = ['https://www.googleapis.com/auth/calendar.events'];
// Google can return the primary calendar under its account ID.

// Use the primary alias for every request and keep account identifiers out of the local schema.
const endpoint = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

function mapEvent(raw) {
  const { id, etag, updated } = raw;
  if (typeof id !== 'string' || !id) throw new Error('Google Calendar returned an invalid event ID.');
  if (raw.status === 'cancelled') return { id, etag, updated, event: null };
  const start = raw.start?.date ?? raw.start?.dateTime;
  const end = raw.end?.date ?? raw.end?.dateTime;
  const allDay = Boolean(raw.start?.date);
  if (typeof start !== 'string' || typeof end !== 'string' || (allDay ? start >= end : !(Date.parse(start) < Date.parse(end)))) return undefined;
  return { id, etag, updated, event: {
    title: (raw.summary?.trim() || 'Untitled event').slice(0, 160), start, end, allDay,
    ...(raw.start?.timeZone && { timeZone: raw.start.timeZone }),
    ...(raw.location && { location: raw.location.slice(0, 1024) }), ...(raw.description && { notes: raw.description.slice(0, 8192) }),
  } };
}

function payload({ title, start, end, allDay, timeZone, notes, location }) {
  const at = (value) => allDay ? { date: value } : { dateTime: value, ...(timeZone && { timeZone }) };
  return { summary: title, start: at(start), end: at(end), description: notes ?? '', location: location ?? '' };
}

/** Calendar protocol implementation. Authentication, redirects, and credential storage are outside it. */
export function googleSyncProvider({ auth, fetch }) {
  const request = async (url, init, signal) => {
    const access = await auth.getGoogleToken(scopes, signal);
    if (!access) throw new Error('Google Calendar sign-in is required.');
    return fetch(url, { ...init, headers: { ...init.headers, Authorization: 'Bearer ' + access }, signal, redirect: 'error' });
  };
  const decode = async (response) => {
    if (!response.ok) throw new Error('Google Calendar request failed (HTTP ' + response.status + ').');
    return response.json();
  };
  const read = async (url, id, signal) => {
    const response = await request(url, {}, signal);
    if (response.status === 404 || response.status === 410) return { id, event: null };
    const remote = mapEvent(await decode(response));
    if (!remote) throw new Error('Google Calendar returned an event without a valid time range.');
    return remote;
  };
  return {
    id: 'google-calendar',
    async pull({ cursor, page }, signal) {
      const url = new URL(endpoint);
      url.search = new URLSearchParams({ maxResults: '250', showDeleted: 'true', singleEvents: 'false',
        ...(cursor && { syncToken: cursor }), ...(page && { pageToken: page }) });
      const response = await request(url, {}, signal);
      if (response.status === 410 && cursor) return { reset: true };
      const result = await decode(response);
      return { changes: (result.items ?? []).map(mapEvent).filter(Boolean), page: result.nextPageToken, cursor: result.nextSyncToken };
    },
    async push(input, signal) {
      const { kind, id, etag } = input;
      const item = endpoint + '/' + encodeURIComponent(id);
      const url = new URL(kind === 'create' ? endpoint : item);
      url.searchParams.set('sendUpdates', kind === 'delete' ? 'none' : input.notify);
      const response = await request(url, {
        method: { create: 'POST', update: 'PATCH', delete: 'DELETE' }[kind],
        headers: { ...(etag && { 'If-Match': etag }), ...(kind !== 'delete' && { 'Content-Type': 'application/json' }) },
        ...(kind !== 'delete' && { body: JSON.stringify({ ...payload(input.event), ...(kind === 'create' && { id }) }) }),
      }, signal);
      if (response.status === 412 || response.status === 409) return { state: 'changed', remote: await read(item, id, signal) };
      if ([404, 410].includes(response.status) && kind === 'update') return { state: 'changed', remote: { id, event: null } };
      if (kind === 'delete' && (response.ok || [404, 410].includes(response.status))) return { state: 'applied', remote: { id, event: null } };
      const remote = mapEvent(await decode(response));
      if (!remote) throw new Error('Google Calendar did not return the saved event.');
      return { state: 'applied', remote };
    },
  };
}

export function bindGoogleCalendar(ports) {
  const { auth, signInAdvanced, status } = bindGoogleAuth(ports);
  return {
    provider: googleSyncProvider({ auth, fetch: ports.fetch }),
    connection: {
      status,
      connect: ({ advanced }, signal) => advanced ? signInAdvanced(advanced, scopes, signal) : auth.signIn(scopes, signal),
      disconnect: () => auth.signOut(),
    },
  };
}
