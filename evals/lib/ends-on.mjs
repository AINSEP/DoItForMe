import { readFakeCalendar } from '../fixtures/fake-calendar.mjs';
import { query } from './db.mjs';

const itemQueries = {
  task: 'SELECT id, title FROM tasks WHERE id NOT IN (SELECT record_id FROM trash_items)',
  deck: "SELECT id, json_extract(draft,'$.title') AS title FROM office_slide_decks WHERE id NOT IN (SELECT record_id FROM trash_items)",
  doc: "SELECT id, title FROM office_items WHERE trashed=0 AND kind IN ('Document','doc')",
  sheet: "SELECT id, title FROM office_items WHERE trashed=0 AND kind IN ('Spreadsheet','sheet')",
  note: "SELECT id, title FROM notes WHERE id NOT IN (SELECT record_id FROM trash_items)",
  file: "SELECT id, name AS title FROM library_items WHERE id NOT IN (SELECT record_id FROM trash_items)",
  view: "SELECT id, json_extract(draft,'$.spec.title') AS title FROM editable_views",
  folder: 'SELECT id, name AS title FROM file_folders WHERE id NOT IN (SELECT record_id FROM trash_items)',
};

function recordId({ kind, route, segment, params }) {
  switch (kind) {
    case 'task': return params.get('task') ?? segment;
    case 'calendarEvent': return params.get('event')?.replace(/^google:/, '');
    case 'deck':
    case 'pdf': return segment;
    case 'doc':
    case 'sheet':
    case 'note': return params.get('id') ?? segment;
    case 'file': return params.get('item')?.replace(/^library:/, '') ?? segment;
    case 'folder': return params.get('folder') ?? segment;
    case 'view': return route.startsWith('view-') ? route.slice(5) : params.get('view');
    default: throw new Error(`Unknown endsOn item kind ${kind}`);
  }
}

function matchingItems({ dataDir, item, textMatch }) {
  const { kind, title } = item;
  if (kind === 'calendarEvent') return readFakeCalendar(dataDir).events.flatMap(({ id, summary, status }) =>
    status !== 'cancelled' && textMatch(title, summary) ? [id] : []);
  const sql = itemQueries[kind === 'pdf' ? 'file' : kind];
  return query({ dataDir, sql }).filter((row) => textMatch(title, row.title)).map(({ id }) => id);
}

/** Check the last assistant route only, never a fixture/user hop or a reply claiming it navigated. */
export function endsOn({ check, routes, dataDir, turnSince, textMatch }) {
  const visits = routes.filter(({ actor, at }) => actor === 'assistant' && at >= turnSince);
  const hash = visits.at(-1)?.hash;
  if (check.stayHere) return { pass: visits.length === 0, detail: hash ? `Assistant navigated to ${hash}` : 'No assistant navigation' };
  if (!hash) return { pass: false, detail: 'No assistant navigation recorded' };
  const [path, search] = hash.replace(/^#\/?/, '').split('?', 2);
  const [route, segment, mode] = path.split('/');
  const params = new URLSearchParams(search);
  const pageMatches = textMatch(check.page, route === 'plugin' ? path : route) && (!check.tab || params.get('tab') === check.tab) && (!check.mode || mode === check.mode);
  if (!pageMatches || !check.item) return { pass: pageMatches, detail: `Last assistant route: ${hash}` };
  const id = recordId({ kind: check.item.kind, route, segment, params });
  const candidates = matchingItems({ dataDir, item: check.item, textMatch });
  if (check.item.kind === 'calendarEvent' && candidates.length === 1) {
    const { start } = readFakeCalendar(dataDir).events.find((event) => event.id === candidates[0]);
    const date = start.date ?? new Intl.DateTimeFormat('sv-SE').format(new Date(start.dateTime));
    if (params.get('date') !== date) return { pass: false, detail: `Last Calendar route ${hash} should show ${date}` };
  }
  return { pass: candidates.length === 1 && id === candidates[0],
    detail: `Last assistant route: ${hash}. ${candidates.length} saved records matched the expected title.` };
}
