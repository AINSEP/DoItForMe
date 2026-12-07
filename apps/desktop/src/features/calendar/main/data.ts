import type { Bounds, CalendarRead, GoogleEvent } from '../contracts/index.ts';
import type { CalendarProvider } from '@difm/contracts';
import { providerPage } from './provider.ts';
import { localEntries, overlaps, type LocalSources } from './sources.ts';

function accessStatus({ level: google, canCreate, canUpdate }: ReturnType<CalendarProvider<AbortSignal>['access']>) {
  return { google, canCreate, canUpdate };
}

async function listRange(provider: CalendarProvider<AbortSignal>, bounds: Bounds, signal: AbortSignal) {
  const events = new Map<string, GoogleEvent>();
  const seen = new Set<string>();
  let token: string | null = null;
  do {
    signal.throwIfAborted();
    const page = providerPage.parse(await provider.call('list', {
      timeMin: bounds.start, timeMax: bounds.end, limit: 12, ...(token === null ? {} : { pageToken: token }),
    }, signal));
    for (const event of page.events) if (event.status !== 'cancelled') events.set(event.eventId, event);
    token = page.nextPageToken;
    if (token && seen.has(token)) throw new Error('Calendar returned a repeated page token.');
    if (token) seen.add(token);
  } while (token);
  return [...events.values()];
}

function recentEvents() {
  const entries = new Map<string, { binding: unknown; event: GoogleEvent }>();
  return {
    forget: (id: string) => { entries.delete(id); },
    remember: (binding: unknown, event: GoogleEvent) => {
      entries.delete(event.eventId);
      entries.set(event.eventId, { binding, event });
      const oldest = entries.keys().next().value;
      if (entries.size > 100 && oldest) entries.delete(oldest);
    },
    find: (binding: unknown, id: string) => {
      const recent = entries.get(id);
      return recent && recent.binding === binding ? recent.event : undefined;
    },
  };
}

function cacheCalendar(provider: CalendarProvider<AbortSignal>) {
  type Snapshot = { binding: unknown; bounds: Bounds; events: GoogleEvent[] };
  const snapshots = new Map<string, Snapshot>();
  const failures = new Set<string>();
  const recent = recentEvents();
  const keyFor = (bounds: Bounds) => JSON.stringify([bounds.start, bounds.end]);
  const forRange = (bounds: Bounds): Pick<CalendarRead, 'google' | 'sync' | 'canCreate' | 'canUpdate'> & { events: GoogleEvent[] } => {
    const access = provider.access();
    const key = keyFor(bounds);
    const exact = snapshots.get(key);
    const saved = access.level === 'unavailable' ? undefined
      : exact?.binding === access.binding ? exact : [...snapshots.values()].findLast((item) => item.binding === access.binding);
    const sync = access.level === 'unavailable' ? 'idle'
      : failures.has(key) ? 'error' : exact && saved === exact ? 'ready' : 'idle';
    return { events: saved?.events ?? [], sync, ...accessStatus(access) };
  };
  const replace = (key: string, snapshot: Snapshot) => {
    const access = provider.access();
    if (access.binding !== snapshot.binding || access.level === 'unavailable') return;
    snapshots.delete(key);
    snapshots.set(key, snapshot);
    const oldest = snapshots.keys().next().value;
    if (snapshots.size > 8 && oldest) snapshots.delete(oldest);
    for (const { eventId } of snapshot.events) recent.forget(eventId);
    failures.delete(key);
  };
  const rememberFailure = (key: string) => {
    failures.add(key);
    const oldest = failures.values().next().value;
    if (failures.size > 8 && oldest) failures.delete(oldest);
  };
  const written = (event: GoogleEvent) => {
    const binding = provider.access().binding;
    recent.remember(binding, event);
    for (const snapshot of snapshots.values()) {
      if (snapshot.binding !== binding) continue;
      const events = snapshot.events.filter((entry) => entry.eventId !== event.eventId);
      if (overlaps(event, snapshot.bounds)) events.push(event);
      snapshot.events = events;
    }
  };
  const findEvent = (id: string) => {
    const current = provider.access();
    if (current.level === 'unavailable') return;
    return recent.find(current.binding, id) ?? [...snapshots.values()].reverse().filter(({ binding }) => binding === current.binding)
      .flatMap(({ events }) => events).find(({ eventId }) => eventId === id);
  };
  return { forRange, replace, rememberFailure, written, keyFor, findEvent };
}

export function calendarData({ provider, local, changed }: {
  provider: CalendarProvider<AbortSignal>; local: LocalSources; changed: () => void;
}) {
  const cache = cacheCalendar(provider);
  const active = new Map<string, symbol>();
  let epoch = 0;
  const read = (bounds: Bounds | null): CalendarRead => {
    if (!bounds) return { bounds, entries: [], ...accessStatus(provider.access()), sync: 'idle' };
    const { events, ...status } = cache.forRange(bounds);
    const entries = localEntries(local, bounds);
    entries.push(...events.filter((event) => overlaps(event, bounds))
      .map((event) => ({ ...event, id: 'google:' + event.eventId, source: 'google' as const })));
    return { bounds, entries, ...status };
  };
  const refresh = async (bounds: Bounds | null, signal?: AbortSignal): Promise<CalendarRead> => {
    if (!bounds) return read(null);
    const key = cache.keyFor(bounds);
    const request = Symbol();
    const version = epoch;
    active.set(key, request);
    const current = () => active.get(key) === request && version === epoch;
    const timeout = AbortSignal.timeout(45_000);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      await provider.restore(requestSignal);
      const access = provider.access();
      if (access.level !== 'unavailable') {
        const events = await listRange(provider, bounds, requestSignal);
        if (current()) cache.replace(key, { bounds, binding: access.binding, events });
      }
    } catch {
      if (current()) cache.rememberFailure(key);
    } finally {
      if (active.get(key) === request) active.delete(key);
    }
    signal?.throwIfAborted();
    changed();
    return read(bounds);
  };

  return { read, refresh, findEvent: cache.findEvent, written: (event: GoogleEvent) => { epoch++; cache.written(event); changed(); } };
}
