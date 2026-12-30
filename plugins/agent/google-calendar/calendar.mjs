import { randomUUID } from 'node:crypto';

const api = 'https://www.googleapis.com/calendar/v3';
const datePattern = /^\d{4}-\d{2}-\d{2}$/u;
const dateTimePattern = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u;
const eventFields = 'id,etag,summary,start,end,location,status,transparency';

export class SignInRequired extends Error {}
class CalendarInputError extends Error {}
class CalendarResponseError extends Error {}

function identifier(value) {
  if (typeof value !== 'string' || !/^[\w@.+#%=-]{1,512}$/u.test(value) || value === '.' || value === '..') {
    throw new Error('Use a valid calendar or event ID.');
  }
  return value;
}

function isDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function instant(value) {
  if (typeof value !== 'string' || !dateTimePattern.test(value) || !isDate(value.slice(0, 10))) {
    throw new CalendarInputError('Use RFC 3339 timestamps with explicit offsets.');
  }
  return Date.parse(value);
}

function timeRange({ timeMin, timeMax }) {
  const start = instant(timeMin);
  const end = instant(timeMax);
  if (start >= end) throw new CalendarInputError('The time range must end after it starts.');
  return { start, end };
}

function zonedTime(timeZone) {
  if (typeof timeZone !== 'string' || !/^[a-z][\w+/-]{0,79}$/iu.test(timeZone)) throw new Error('Use an IANA time zone.');
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      fractionalSecondDigits: 3, hourCycle: 'h23', timeZoneName: 'longOffset',
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new CalendarInputError('Use an IANA time zone.', { cause: error });
  }
  return (instant) => {
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
    const signAndOffset = parts.timeZoneName.slice(3) || 'Z';
    const fraction = parts.fractionalSecond === '000' ? '' : `.${parts.fractionalSecond}`;
    return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${fraction}${signAndOffset}`;
  };
}

function eventsUrl(calendarId, eventId) {
  const collection = `${api}/calendars/${encodeURIComponent(identifier(calendarId))}/events`;
  return new URL(eventId === undefined ? collection : `${collection}/${encodeURIComponent(identifier(eventId))}`);
}

async function request(url, { credential, signal, method = 'GET', body, etag, fetch = globalThis.fetch }) {
  const response = await fetch(url, {
    method, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    headers: { Accept: 'application/json', Authorization: `Bearer ${credential}`,
      ...(body && { 'Content-Type': 'application/json' }), ...(etag && { 'If-Match': etag }) },
    body: body && JSON.stringify(body),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 401) throw new SignInRequired();
    if (response.status === 409 && body?.id) throw new Error('An event with this ID may already exist. Check the calendar before trying again.');
    if (response.status === 412) throw new Error('The event has changed. List it again and review the latest details before updating.');
    throw new Error(`Google Calendar returned HTTP ${response.status}.`);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1_000_000) throw new Error('The calendar response is too large. Use a smaller page or time range.');
      chunks.push(value);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw new CalendarResponseError('Google Calendar returned an unreadable response.', { cause: error });
    }
  } finally {
    await reader.cancel();
  }
}

function eventRow(event, calendarId) {
  if (!event?.id || !event.etag || !event.start || !event.end) throw new Error('Google Calendar returned incomplete event data.');
  return { calendarId, eventId: event.id, etag: event.etag, title: event.summary ?? '(Untitled event)',
    start: event.start?.dateTime ?? event.start?.date, end: event.end?.dateTime ?? event.end?.date,
    allDay: Boolean(event.start?.date), location: event.location ?? '', status: event.status, transparency: event.transparency };
}

export async function listEvents({ calendarId = 'primary', timeMin, timeMax, timeZone, limit = 20, pageToken }, context) {
  timeRange({ timeMin, timeMax });
  if (timeZone !== undefined) zonedTime(timeZone);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Use a page size from 1 to 50.');
  if (pageToken !== undefined && (typeof pageToken !== 'string' || !pageToken.length || pageToken.length > 2048)) {
    throw new Error('Use the page token returned by the previous list call.');
  }
  const url = eventsUrl(calendarId);
  url.search = new URLSearchParams({ timeMin, timeMax, maxResults: String(limit), singleEvents: 'true', showDeleted: 'false', orderBy: 'startTime',
    fields: `timeZone,nextPageToken,items(${eventFields})`, ...(timeZone && { timeZone }), ...(pageToken && { pageToken }) });
  const data = await request(url, context);
  return { calendarId, timeZone: data.timeZone, events: (data.items ?? []).filter(({ status }) => status !== 'cancelled').map((event) => eventRow(event, calendarId)),
    nextPageToken: data.nextPageToken ?? null };
}

function readBusy(entry, { start, end }) {
  if (entry?.errors?.length || !Array.isArray(entry?.busy)) return null;
  try {
    return entry.busy.map(({ start: from, end: to }) => timeRange({ timeMin: from, timeMax: to }))
      .map((span) => ({ start: Math.max(start, span.start), end: Math.min(end, span.end) }))
      .filter((span) => span.start < span.end);
  } catch (error) {
    if (error instanceof CalendarInputError || error instanceof TypeError) return null;
    throw error;
  }
}

function freeSpans(busy, { start, end }) {
  const free = [];
  let cursor = start;
  for (const span of busy.toSorted((a, b) => a.start - b.start)) {
    if (span.start > cursor) free.push({ start: cursor, end: span.start });
    cursor = Math.max(cursor, span.end);
  }
  if (cursor < end) free.push({ start: cursor, end });
  return free;
}

export async function freeBusy({ calendarIds = ['primary'], timeMin, timeMax, timeZone }, context) {
  if (!Array.isArray(calendarIds) || calendarIds.length < 1 || calendarIds.length > 10) throw new Error('Supply 1 to 10 calendar IDs.');
  const ids = [...new Set(calendarIds.map(identifier))];
  const range = timeRange({ timeMin, timeMax });
  const format = zonedTime(timeZone);
  const data = await request(`${api}/freeBusy`, { ...context, method: 'POST',
    body: { timeMin, timeMax, timeZone, groupExpansionMax: 1, calendarExpansionMax: ids.length, items: ids.map((id) => ({ id })) } });
  const calendars = data.calendars ?? {};
  const groups = data.groups ?? {};
  // Google can return the primary calendar under its account ID.
  const unmatched = Object.keys(calendars).filter((id) => !ids.includes(id));
  const primary = !Object.keys(groups).length && unmatched.length === 1 ? unmatched[0] : 'primary';
  const busy = [];
  const unavailable = [];
  for (const calendarId of ids) {
    const key = calendarId === 'primary' && !Object.hasOwn(calendars, calendarId) ? primary : calendarId;
    const spans = !Object.hasOwn(groups, calendarId) && Object.hasOwn(calendars, key) ? readBusy(calendars[key], range) : null;
    if (spans) busy.push(...spans.map((span) => ({ calendarId, ...span })));
    else unavailable.push({ calendarId, status: 'Availability unavailable' });
  }
  const row = (span) => ({ ...span, start: format(span.start), end: format(span.end) });
  return { timeZone, ...row(range), complete: unavailable.length === 0, busy: busy.map(row), unavailable,
    free: unavailable.length ? [] : freeSpans(busy, range).map((span) => ({ ...row(span), minutes: (span.end - span.start) / 60_000 })) };
}

function eventTime({ start, end, timeZone }) {
  if (isDate(start) && isDate(end)) {
    if (start >= end || timeZone !== undefined) throw new Error('Use an exclusive end date and omit timeZone for all-day events.');
    return { start: { date: start }, end: { date: end } };
  }
  const range = timeRange({ timeMin: start, timeMax: end });
  if (timeZone !== undefined) {
    const format = zonedTime(timeZone);
    if (!format(range.start).startsWith(start.slice(0, 19)) || !format(range.end).startsWith(end.slice(0, 19))) {
      throw new Error('Use the UTC offset in effect at each event time in the selected time zone.');
    }
  }
  const time = (value) => ({ dateTime: value, ...(timeZone && { timeZone }) });
  return { start: time(start), end: time(end) };
}

function eventText({ title, description, location }, requireTitle) {
  if ((requireTitle || title !== undefined) && (typeof title !== 'string' || !title.trim() || title.length > 160)) {
    throw new Error('Supply an event title of up to 160 characters.');
  }
  if ((description !== undefined && (typeof description !== 'string' || description.length > 1200)) ||
      (location !== undefined && (typeof location !== 'string' || location.length > 240))) {
    throw new Error('Use a shorter event description or location.');
  }
  return { summary: title?.trim(), description, location };
}

function attendeesList(attendees) {
  if (attendees === undefined) return [];
  if (!Array.isArray(attendees) || attendees.length > 20 || attendees.some((email) =>
    typeof email !== 'string' || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(email))) {
    throw new Error('Supply up to 20 attendee email addresses.');
  }
  return [...new Set(attendees)];
}

function notifications(sendUpdates) {
  if (!['all', 'externalOnly', 'none'].includes(sendUpdates)) throw new Error('Choose which guests Google Calendar should notify.');
  return sendUpdates;
}

export function proposeEvent(input) {
  const { calendarId = 'primary', start, end, timeZone } = input;
  identifier(calendarId);
  const { summary: title, description, location } = eventText(input, true);
  const time = eventTime(input);
  const attendees = attendeesList(input.attendees);
  const sendUpdates = notifications(input.sendUpdates ?? (attendees.length ? 'all' : 'none'));
  return { status: 'draft', draft: { calendarId, eventId: randomUUID().replaceAll('-', ''), title, start, end,
    timeZone, allDay: Boolean(time.start.date), description, location, attendees, sendUpdates } };
}

export async function createEvent(input, context) {
  const { calendarId, eventId, sendUpdates } = input;
  if (typeof eventId !== 'string' || !/^[0-9a-v]{5,64}$/u.test(eventId)) throw new Error('Use the event ID returned by the draft.');
  const body = { id: eventId, ...eventText(input, true), ...eventTime(input), attendees: attendeesList(input.attendees).map((email) => ({ email })) };
  const url = eventsUrl(calendarId);
  url.search = new URLSearchParams({ sendUpdates: notifications(sendUpdates), fields: eventFields });
  const event = await request(url, { ...context, method: 'POST', body });
  return { status: 'created', event: eventRow(event, calendarId) };
}

// The approval shows the event by name and start, so both must match what is being changed.
async function checkCurrent({ calendarId, eventId, etag, currentTitle, currentStart }, context) {
  const url = eventsUrl(calendarId, identifier(eventId));
  url.search = new URLSearchParams({ fields: eventFields });
  const event = eventRow(await request(url, context), calendarId);
  // Times are compared as instants: a listing in another time zone writes the same start differently.
  const sameStart = event.allDay ? currentStart === event.start
    : dateTimePattern.test(currentStart) && Date.parse(currentStart) === Date.parse(event.start);
  if (event.etag !== etag || event.title !== currentTitle || !sameStart) {
    throw new Error('The event does not match the approved title and start. List it again and review the latest details before updating.');
  }
}

export async function updateEvent(input, context) {
  const { calendarId, eventId, etag, start, end, timeZone, sendUpdates } = input;
  if (typeof etag !== 'string' || !/^"[\x21\x23-\x7e]{1,160}"$/u.test(etag)) throw new Error('Use the ETag from the latest event listing.');
  const changesTime = start !== undefined || end !== undefined || timeZone !== undefined;
  const body = { ...eventText(input, false), ...(changesTime && eventTime(input)) };
  if (Object.values(body).every((value) => value === undefined)) throw new Error('Supply at least one change to the event.');
  const url = eventsUrl(calendarId, identifier(eventId));
  url.search = new URLSearchParams({ sendUpdates: notifications(sendUpdates), fields: eventFields });
  await checkCurrent(input, context);
  const event = await request(url, { ...context, method: 'PATCH', body, etag });
  return { status: 'updated', event: eventRow(event, calendarId) };
}
