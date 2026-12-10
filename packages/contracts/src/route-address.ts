import { QueryParams } from './query-params.ts';

/** The URL vocabulary is deliberately narrower than arbitrary query parameter values. */
const pathFamilies = new Map([
  ['slides', 'deck'], ['notes', 'note'], ['sheets', 'library'], ['pdfs', 'pdf'],
  ['design', 'board'], ['tasks', 'task'], ['folders', 'library'], ['files', 'library'],
  ['library', 'library'], ['library-media', 'library'], ['library-documents', 'library'],
]);

const queries: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'office-docs': { id: 'doc' }, 'office-sheets': { id: 'sheet' },
  views: { view: 'view' }, custom: { view: 'view' },
  tasks: { task: 'task', sticky: 'sticky', phoneRun: 'phone' }, stickies: { sticky: 'sticky' },
  'work-inbox': { task: 'task', phoneRun: 'phone' },
  folders: { folder: 'folder', item: 'file' }, files: { folder: 'folder', item: 'file' },
  chat: { conversation: 'chat', message: 'message', approval: 'approval' },
  schedules: { run: 'run', schedule: 'schedule' }, memory: { id: 'memory' },
  dashboard: { notification: 'notification' }, calendar: { event: 'event' },
  'action-items': { item: 'action-item' }, playground: { chart: 'chart' },
};
const fileFamilies = new Map([['library', 'library'], ['office', 'office'],
  ['deck', 'deck'], ['board', 'board'], ['page', 'view']]);

export type RouteAddress = { family: string; id: string; slug: string };
export type RouteLookup = (family: string, address: string, parent?: string) => Omit<RouteAddress, 'family'> | undefined;

type Key = { family: string; value: string; prefix?: string; suffix?: string };
type MapAddress = (family: string, value: string, parent?: string) => string;

function splitFile(value: string): Key | undefined {
  const [key, id, ...rest] = value.split(':');
  const kind = key && fileFamilies.get(key);
  return kind && id && !rest.length ? { family: kind, value: id, prefix: key + ':' } : undefined;
}

function splitEvent(raw: string): Key | undefined {
  const [family, value, occurrence] = raw.split(':');
  if (family === 'task' && value) return { family, value, prefix: 'task:' };
  if (family === 'schedule' && value && occurrence) return { family, value, prefix: 'schedule:', suffix: ':' + occurrence };
}

function splitKey(family: string, value: string): Key | undefined {
  if (family === 'file') return splitFile(value);
  if (family === 'event') return splitEvent(value) ?? { family, value };
  return { family, value };
}

function mapPath(segments: string[], mapAddress: MapAddress, records: RouteAddress[]) {
  const route = segments[0] ?? '';
  const family = pathFamilies.get(route);
  if (route.startsWith('view-')) segments[0] = 'view-' + mapAddress('view', route.slice(5));
  else if (family && segments[1]) segments[1] = mapAddress(family, segments[1]);
  if (route === 'slides' && segments[2] === 'present' && segments[4]) {
    segments[4] = mapAddress('slide', segments[4], records[0]?.id ?? segments[1]);
  }
  return segments.join('/');
}

function routeQueryKeys(route: string) {
  if (Object.hasOwn(queries, route)) return queries[route];
  return route.startsWith('tasks-') ? queries.tasks : undefined;
}

function mapQuery(query: string, route: string, mapAddress: MapAddress) {
  const keys = routeQueryKeys(route);
  if (!keys) return query;
  return query.split('&').map((part) => {
    const [key, value] = new QueryParams(part)[Symbol.iterator]().next().value ?? [];
    const family = key && Object.hasOwn(keys, key) ? keys[key] : undefined;
    if (!key || !family || !value) return part;
    const mapped = mapAddress(family, value);
    return mapped === value ? part : new QueryParams([[key, mapped]]).toString();
  }).join('&');
}

/** Translate a hash at the navigation boundary, preserving unrelated parameters and route state. */
export function translateRouteHash(input: string, lookup: RouteLookup, direction: 'slug' | 'id') {
  const delimiter = input.indexOf('?');
  const path = delimiter < 0 ? input : input.slice(0, delimiter);
  const barePath = path.replace(/^#\/?/u, '');
  const segments = barePath.split('/');
  const route = segments[0] ?? '';
  const records: RouteAddress[] = [];
  const mapAddress: MapAddress = (family, raw, parent) => {
    const key = splitKey(family, raw);
    const found = key && lookup(key.family, key.value, parent);
    if (!key || !found) return raw;
    records.push({ family: key.family, ...found });
    return (key.prefix ?? '') + found[direction] + (key.suffix ?? '');
  };
  const translatedPath = mapPath(segments, mapAddress, records);
  const hash = translatedPath === barePath ? path : '#/' + translatedPath;
  const query = delimiter < 0 ? '' : '?' + mapQuery(input.slice(delimiter + 1), route, mapAddress);
  return { hash: hash + query, records };
}

/** Guarded route lookups should not attempt IPC on static hashes. */
export function hasRouteAddress(hash: string) {
  let found = false;
  translateRouteHash(hash, () => { found = true; return undefined; }, 'slug');
  return found;
}

export type RouteTranslation = { canonical: string; internal: string; records: RouteAddress[] };

function linkableRoute(route: string) {
  return pathFamilies.has(route) || Object.hasOwn(queries, route) || route.startsWith('tasks-') || route.startsWith('view-') || route === 'plugin';
}

/** Convert a workspace deep link to a same-origin hash without navigating to its authority. */
export function hashFromWorkspaceLink(value: string) {
  if (!value.startsWith('difm://') || value.length > 8192) return;
  const match = /^difm:\/\/([a-z][a-z0-9/-]*)(\?[^#]*)?$/iu.exec(value);
  const path = match?.[1];
  if (!path) return;
  const [route] = path.split('/');
  if (!route || !linkableRoute(route)) return;
  return '#/' + path + (match?.[2] ?? '');
}
