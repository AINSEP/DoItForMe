import { chatRun, type ChatRunCaller, type ChatSearchHit } from '@difm/contracts';
import type { CommandCaller } from '../commands/service.ts';

export const searchAreaNames = ['memory', 'waiting-memory', 'notes', 'folders', 'files', 'library', 'chats', 'tasks',
  'calendar', 'schedules', 'charts', 'action-items'] as const;
export type SearchAreaName = typeof searchAreaNames[number];

/** `id` names the stored item, not the area that found it, so one item found twice is shown once. */
export type SearchHit = { id: string; type: string; title: string; href: string; snippet?: string; status?: 'waiting-for-review' };
export type Found = { hits: SearchHit[]; more: boolean; covers?: string };

export type WaitingMemories = (input: { query: string; runId: string; limit: number }) => {
  entries: { id: string; text: string; kind: string }[]; more: boolean;
};

export type SearchContext = {
  query: string; limit: number; caller: CommandCaller;
  /** Runs another command as this caller, so that command's own access checks still decide. */
  call: (id: string, input: unknown) => Promise<unknown>;
};
export type SearchArea = { name: SearchAreaName; command?: string; find: (context: SearchContext) => Found | Promise<Found> };

const dayMs = 86_400_000;
// calendar.read takes at most 50 days at a time.
const calendarChunk = { days: 50, count: 9, past: 100 };
const actionItemPages = 5;
const route = (path: string, id: string) => `#/${path}/${encodeURIComponent(id)}`;
const found = <T,>(rows: readonly T[], hit: (row: T) => SearchHit, more = false): Found => ({ hits: rows.map(hit), more });

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
}

/** For lists that cannot take a query: every word must appear somewhere in the item's text. */
export function matchesWords(query: string, value: unknown) {
  const text = strings(value).join(' ').toLocaleLowerCase();
  return query.toLocaleLowerCase().split(/\s+/u).every((word) => text.includes(word));
}

const memoryHit = ({ id, text, kind }: { id: string; text: string; kind: string }): SearchHit =>
  ({ id: 'memory:' + id, type: kind, title: text, href: '#/memory?id=' + encodeURIComponent(id) });

async function savedMemory({ query, call }: SearchContext): Promise<Found> {
  const { entries } = await call('memory.search', { query }) as { entries: { id: string; text: string; kind: string }[] };
  // memory.search returns its best six and no total, so a full answer may have been cut.
  return found(entries, memoryHit, entries.length >= 6);
}

const waitingMemory = (waiting: WaitingMemories) => ({ query, limit, caller }: SearchContext): Found => {
  const { runId } = chatRun(caller as ChatRunCaller);
  const { entries, more } = waiting({ query, runId, limit });
  return { ...found(entries, (entry) => ({ ...memoryHit(entry), status: 'waiting-for-review' }), more),
    covers: 'Not saved yet: these are waiting in Needs review.' };
};

async function notes({ query, call }: SearchContext): Promise<Found> {
  const page = await call('note.search', { query }) as { notes: { id: string; title: string; tags?: string[] }[]; truncated: boolean };
  return found(page.notes, ({ id, title, tags }) => ({ id: 'note:' + id, type: 'note', title, href: route('notes', id),
    snippet: tags?.join(', ') || undefined }), page.truncated);
}

async function folders({ query, call }: SearchContext): Promise<Found> {
  const page = await call('files.list', { query, everywhere: true }) as { folders: { id: string; path: string; items: number }[] };
  return found(page.folders, ({ id, path, items }) => ({ id: 'folder:' + id, type: 'folder', title: path,
    href: '#/folders?folder=' + encodeURIComponent(id), snippet: `${items} items` }));
}

type FileRow = { key: string; name: string; kind: string; folder: string; href: string; excerpt?: string };
async function files({ query, limit, call }: SearchContext): Promise<Found> {
  const asked = Math.min(limit + 1, 20);
  const { matches } = await call('files.locate', { query, limit: asked }) as { matches: FileRow[] };
  return found(matches, ({ key, name, kind, folder, href, excerpt }) => ({ id: key, type: kind, title: name, href,
    snippet: excerpt ?? (folder || undefined) }), matches.length >= asked);
}

type LibraryPage = {
  items: { reference: string; name: string; kind: string; tags?: string[] }[];
  stickies?: { reference: string; name: string }[]; nextOffset?: number | null;
};
async function library({ query, call }: SearchContext): Promise<Found> {
  const page = await call('library.search', { query }) as LibraryPage;
  const items = page.items.map(({ reference, name, kind, tags }): SearchHit => {
    const id = reference.replace(/^LIB:/u, '');
    return { id: 'library:' + id, type: kind, title: name, href: route('library', id), snippet: tags?.join(', ') || undefined };
  });
  const stickies = (page.stickies ?? []).map(({ reference, name }): SearchHit => {
    const id = reference.replace(/^NOTE:/u, '');
    return { id: 'note:' + id, type: 'sticky', title: name, href: route('notes', id) };
  });
  return { hits: [...items, ...stickies], more: page.nextOffset != null };
}

async function chats({ query, call, caller }: SearchContext): Promise<Found> {
  const hits = await call('chat.search', { query }) as ChatSearchHit[];
  const oneChat = caller.actor === 'agent' && caller.scope.startsWith('ag-ui-');
  return { ...found(hits, ({ messageId, title, snippet, href }) => ({ id: 'chat:' + messageId, type: 'chat',
    title: title ?? 'Untitled chat', href, snippet })), covers: oneChat ? 'This chat only.' : undefined };
}

async function tasks({ query, limit, call }: SearchContext): Promise<Found> {
  const page = await call('task.list', { query, limit: limit + 1 }) as { rows: { id: string; title: string; status?: string }[]; total: number };
  return found(page.rows, ({ id, title, status }) => ({ id: 'task:' + id, type: 'task', title, href: route('tasks', id),
    snippet: status }), page.total > page.rows.length);
}

type Entry = { id: string; source: string; title: string; start: string; location?: string; notes?: string };
function eventDay(start: string, timeZone?: string) {
  return start.length === 10 ? start : new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone }).format(new Date(start));
}

async function calendar({ query, call, caller }: SearchContext): Promise<Found> {
  const at = (chunk: number) => new Date(Date.now() + (chunk * calendarChunk.days - calendarChunk.past) * dayMs).toISOString();
  const zone = caller.timeZone ? { timeZone: caller.timeZone } : {};
  const reads = await Promise.all(Array.from({ length: calendarChunk.count }, (_, chunk) =>
    call('calendar.read', { bounds: { start: at(chunk), end: at(chunk + 1), ...zone } }) as Promise<{ entries: Entry[] }>));
  // An event that spans two chunks comes back from both. Task due dates and scheduled runs have their own areas.
  const events = [...new Map(reads.flatMap(({ entries }) => entries).filter(({ source }) => source === 'event')
    .map((entry) => [entry.id, entry])).values()]
    .filter(({ title, location, notes: text }) => matchesWords(query, [title, location, text]));
  const distance = ({ start }: Entry) => Math.abs(Date.parse(start) - Date.now());
  const hits = found(events.sort((a, b) => distance(a) - distance(b)), ({ id, title, start, location }) => ({ id, type: 'event', title,
    href: '#/calendar?' + new URLSearchParams({ date: eventDay(start, caller.timeZone), event: id }),
    snippet: [start, location].filter(Boolean).join(' · ') }));
  return { ...hits, covers: `Events from ${at(0).slice(0, 10)} to ${at(calendarChunk.count).slice(0, 10)}.` };
}

type Schedule = { id: string; name: string; job?: unknown };
async function schedules({ query, call }: SearchContext): Promise<Found> {
  const page = await call('schedule.list', { limit: 100 }) as { schedules: Schedule[]; nextOffset: number | null };
  return found(page.schedules.filter(({ name, job }) => matchesWords(query, [name, job])),
    ({ id, name }) => ({ id: 'schedule:' + id, type: 'schedule', title: name, href: '#/schedules' }), page.nextOffset !== null);
}

type Chart = { id: string; name?: string; description?: string; spec: { title?: string } };
async function charts({ query, limit, call }: SearchContext): Promise<Found> {
  const rows = await call('visualization.search', { query, limit: limit + 1 }) as Chart[];
  return found(rows, ({ id, name, description, spec }) => ({ id: 'chart:' + id, type: 'chart', title: name ?? spec.title ?? 'Chart',
    href: '#/playground?' + new URLSearchParams({ tab: 'saved', chart: id }), snippet: description }));
}

type ActionItem = { id: string; title: string; sourceTitle: string; quote: string };
async function actionItems({ query, call }: SearchContext): Promise<Found> {
  const rows: ActionItem[] = [];
  let offset = 0, total = 0;
  for (let page = 0; page < actionItemPages && (page === 0 || offset < total); page += 1) {
    const result = await call('actionItems.list', { offset }) as { items: ActionItem[]; total: number };
    rows.push(...result.items);
    offset += result.items.length;
    total = result.total;
  }
  const hits = found(rows.filter(({ title, sourceTitle, quote }) => matchesWords(query, [title, sourceTitle, quote])),
    ({ id, title, sourceTitle }) => ({ id: 'action-item:' + id, type: 'action-item', title, snippet: sourceTitle, status: 'waiting-for-review',
      href: '#/action-items?' + new URLSearchParams({ item: id, view: 'details' }) }), offset < total);
  return { ...hits, covers: 'Proposals waiting for review.' };
}

/** In this order: when two areas find one item, the earlier one keeps it. */
export function searchAreas({ waiting }: { waiting: WaitingMemories }): SearchArea[] {
  return [
    { name: 'memory', command: 'memory.search', find: savedMemory },
    { name: 'waiting-memory', find: waitingMemory(waiting) },
    { name: 'notes', command: 'note.search', find: notes },
    { name: 'folders', command: 'files.list', find: folders },
    { name: 'files', command: 'files.locate', find: files },
    { name: 'library', command: 'library.search', find: library },
    { name: 'chats', command: 'chat.search', find: chats },
    { name: 'tasks', command: 'task.list', find: tasks },
    { name: 'calendar', command: 'calendar.read', find: calendar },
    { name: 'schedules', command: 'schedule.list', find: schedules },
    { name: 'charts', command: 'visualization.search', find: charts },
    { name: 'action-items', command: 'actionItems.list', find: actionItems },
  ];
}
