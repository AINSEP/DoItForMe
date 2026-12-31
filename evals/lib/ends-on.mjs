import { query } from './db.mjs';
import { routeHashWithRecordIds } from './route-slugs.mjs';
import { routeOfUrl } from './route-url.mjs';

const itemQueries = {
  calendarEvent: 'SELECT id, title, start FROM agent_plugin_calendar_events WHERE deleted_at IS NULL',
  task: 'SELECT id, title FROM tasks WHERE id NOT IN (SELECT record_id FROM trash_items)',
  deck: "SELECT id, json_extract(draft,'$.title') AS title FROM office_slide_decks WHERE id NOT IN (SELECT record_id FROM trash_items)",
  doc: "SELECT id, title FROM office_items WHERE trashed=0 AND kind IN ('Document','doc')",
  sheet: "SELECT id, title FROM office_items WHERE trashed=0 AND kind IN ('Spreadsheet','sheet')",
  note: "SELECT id, title FROM notes WHERE id NOT IN (SELECT record_id FROM trash_items)",
  file: "SELECT id, name AS title FROM library_items WHERE id NOT IN (SELECT record_id FROM trash_items)",
  pdf: "SELECT id, name AS title FROM library_items WHERE mime='application/pdf' AND id NOT IN (SELECT record_id FROM trash_items)",
  view: "SELECT id, json_extract(draft,'$.spec.title') AS title FROM editable_views",
  folder: 'SELECT id, name AS title FROM file_folders WHERE id NOT IN (SELECT record_id FROM trash_items)',
};

function recordId({ kind, route, segment, params }) {
  switch (kind) {
    case 'task': return params.get('task') ?? segment;
    case 'calendarEvent': return params.get('event')?.replace(/^event:/, '');
    case 'deck': return segment;
    case 'pdf': return route === 'folders' ? /^library:([^:]+)$/u.exec(params.get('item') ?? '')?.[1] : segment;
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
  const sql = itemQueries[kind];
  return query({ dataDir, sql }).filter((row) => textMatch(title, row.title));
}

function matchRoute({ check, hash, dataDir, textMatch }) {
  const [path, search] = routeHashWithRecordIds(dataDir, hash).replace(/^#?\/?/, '').split('?', 2);
  const [route, segment, mode] = path.split('/');
  const params = new URLSearchParams(search);
  const filesViewer = check.filesViewer && check.item?.kind === 'pdf' && route === 'folders' && !segment && params.get('tab') === 'viewer';
  const legacy = textMatch(check.page, route === 'plugin' ? path : route) && (!check.tab || params.get('tab') === check.tab) &&
    (!check.mode || mode === check.mode) && (!check.filesViewer || path === `pdfs/${segment}`);
  const pageMatches = filesViewer || legacy;
  if (!pageMatches || !check.item) return { pass: pageMatches, detail: `Last assistant route: ${hash}` };
  const id = recordId({ kind: check.item.kind, route, segment, params });
  const candidates = matchingItems({ dataDir, item: check.item, textMatch });
  if (check.item.kind === 'calendarEvent' && candidates.length === 1) {
    const { start } = candidates[0];
    const date = /^\d{4}-\d{2}-\d{2}$/u.test(start) ? start : new Intl.DateTimeFormat('sv-SE').format(new Date(start));
    if (params.get('date') !== date) return { pass: false, detail: `Last Calendar route ${hash} should show ${date}` };
  }
  return { pass: candidates.length === 1 && id === candidates[0].id,
    detail: `Last assistant route: ${hash}. ${candidates.length} saved records matched the expected title.` };
}

/** Require assistant navigation, or explicit evidence that the assistant already reached the item. */
export function endsOn({ check, routes, dataDir, turnSince, textMatch, url }) {
  const currentTurn = routes.filter(({ at }) => at >= turnSince);
  // Check the last assistant route only, never a fixture/user hop or a reply claiming it navigated.
  const assistant = currentTurn.filter(({ actor }) => actor === 'assistant').at(-1);
  if (check.stayHere) return { pass: !assistant, detail: assistant ? `Assistant navigated to ${assistant.hash}` : 'No assistant navigation' };
  const match = (hash) => matchRoute({ check, hash, dataDir, textMatch });
  if (assistant) {
    const result = match(assistant.hash);
    if ((!check.acceptAlreadyThere && !check.filesViewer) || !result.pass) return result;
    const hash = url ? routeOfUrl(url) : '';
    if (currentTurn.at(-1) === assistant && hash && match(hash).pass) return result;
    return { pass: false, detail: `Assistant reached ${assistant.hash}, but did not leave the current page at that destination` };
  }
  if (!check.acceptAlreadyThere) return { pass: false, detail: 'No assistant navigation recorded' };
  const last = routes.at(-1);
  if (currentTurn.length || last?.actor !== 'assistant' || !check.item) {
    return { pass: false, detail: 'No unchanged destination reached by the assistant' };
  }
  const hash = url ? routeOfUrl(url) : '';
  if (!match(last.hash).pass || !match(hash).pass) {
    return { pass: false, detail: `Previous assistant route ${last.hash} and current route ${hash} must both name the exact destination` };
  }
  return { pass: true, detail: `already there (assistant route at ${new Date(last.at).toISOString()})` };
}
