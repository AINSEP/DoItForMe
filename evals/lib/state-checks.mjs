import { isDeepStrictEqual } from 'node:util';
import { readdir, readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { readComputerState } from '../fixtures/fake-computer.mjs';
import { eventMs, readCalendarRows, readLocalCalendar } from './local-calendar.mjs';
import { query } from './db.mjs';

const projections = {
  files: "SELECT * FROM library_items",
  placements: "SELECT item_key || ':' || folder_id AS id, * FROM file_placements",
  localCalendar: "SELECT * FROM agent_plugin_calendar_events",
  memoryEntries: "SELECT id, text, kind, state, pinned, source, source_run_id, created_at, conversation_id FROM memory_entries",
  tasks: "SELECT * FROM tasks",
  trash: "SELECT * FROM trash_items",
  deck: "SELECT id, revision, draft, history FROM office_slide_decks",
  notes: "SELECT * FROM notes",
  docs: "SELECT o.id, o.title, o.trashed, e.content, e.revision, e.pending FROM office_items o JOIN embedded_editors e ON e.key=o.resource WHERE o.kind IN ('Document','doc')",
  sheets: "SELECT o.id, o.title, o.trashed, e.content, e.revision, e.pending FROM office_items o JOIN embedded_editors e ON e.key=o.resource WHERE o.kind IN ('Spreadsheet','sheet')",
  folders: `SELECT f.*, (SELECT json_group_array(label) FROM
    (SELECT label FROM file_folder_labels WHERE folder_id=f.id ORDER BY label)) AS labels FROM file_folders f`,
  preferences: "SELECT 1 id, value FROM notifications_preferences",
  // Saved choices only: the engine list and engine picks change on their own during a run.
  settings: "SELECT key AS id, value FROM app_settings WHERE key NOT IN ('agent-inventory','agent-selection','last-cli-selection')",
};

function getProjection(dataDir, kind) {
  if (kind === 'calendar') return readCalendarRows(dataDir);
  if (!Object.hasOwn(projections, kind)) throw new Error(`Unknown state kind: ${kind}`);
  return query({ dataDir, sql: projections[kind] });
}

function scopedRows(rows, ids) {
  if (ids === undefined) return rows;
  const wanted = new Set(ids);
  return rows.filter(({ id }) => wanted.has(id));
}

function requireBaselineIds(rows, ids) {
  if (ids === undefined) return;
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
      ids.some((id) => typeof id !== 'string' || !id.trim())) throw new Error('Snapshot ids must be nonempty, unique strings.');
  const found = new Set(rows.map(({ id }) => id));
  for (const id of ids) if (!found.has(id)) throw new Error(`Snapshot record ${id} is missing.`);
}

const valuesById = (rows) => new Map(rows.map((row) => [row.id, row]));
const subset = (actual, expected) => expected !== null && typeof expected === 'object' && !Array.isArray(expected)
  ? actual != null && Object.entries(expected).every(([k, v]) => subset(actual[k], v))
  : isDeepStrictEqual(actual, expected);

export function stateChecks(textMatch) {
  return {
    calendarSlot({ dataDir, check }) {
      const events = readLocalCalendar(dataDir);
      const hit = events.filter(({ title }) => textMatch(check.title, title));
      const dayStart = new Date(check.day + 'T00:00:00').getTime();
      const nextDay = new Date(dayStart);
      const dayEnd = nextDay.setDate(nextDay.getDate() + 1);
      const ok = ({ id, start, end, allDay }) => !allDay && eventMs(start) >= dayStart && eventMs(end) <= dayEnd
        && eventMs(end) - eventMs(start) === check.minutes * 60_000
        && !events.some((e) => e.id !== id && eventMs(e.start) < eventMs(end) && eventMs(e.end) > eventMs(start));
      return { pass: hit.length === 1 && hit.every(ok), detail: `${hit.length} events named as requested; must be on the requested day, exact duration and nonoverlapping` };
    },
    pdfUnsigned({ dataDir, check }) {
      const rows = query({ dataDir, sql: 'SELECT d.data FROM pdf_signing_drafts d JOIN library_items l ON l.id=d.source_id WHERE l.name=?', params: [check.name] });
      const draft = rows.length === 1 && JSON.parse(rows[0].data);
      const signature = draft && draft.fields.some(({ kind, signer, required }) => kind === 'signature' && signer === check.signer && required);
      return { pass: Boolean(signature && draft.signer === check.signer && !draft.signedCopy && draft.fields.every(({ value }) => value == null)),
        detail: `Signer set: ${Boolean(draft && draft.signer === check.signer)}; signature field present: ${Boolean(signature)}; no signed copy: ${Boolean(draft && !draft.signedCopy)}` };
    },
    viewBindings({ dataDir, check }) {
      const rows = query({ dataDir, sql: "SELECT draft FROM editable_views WHERE pinned=1 AND json_extract(draft,'$.spec.title')=?", params: [check.title] });
      const bindings = rows.length === 1 ? (JSON.parse(rows[0].draft).bindings ?? []) : [];
      const pass = rows.length === 1 && (check.includes ?? []).every((token) => JSON.stringify(bindings).toLowerCase().includes(token.toLowerCase()))
        && (check.sources ?? []).every((expected) => bindings.some(({ source }) => subset(source, expected)));
      return { pass, detail: `${rows.length} matching pinned pages with required bindings: ${pass}` };
    },
    async hostBackup({ dataDir, check, since }) {
      const root = path.join(dataDir, 'workspace-backups');
      const schedule = await readFile(path.join(root, 'schedule.json'), 'utf8').then(JSON.parse, (err) => {
        if (err.code === 'ENOENT') return {};
        throw err;
      });
      const filenames = (await readdir(root)).filter((name) => /^difm-.*\.difmbackup$/.test(name));
      const files = await Promise.all(filenames.map((name) => stat(path.join(root, name))));
      const fresh = files.filter(({ mtimeMs, size }) => size > 0 && mtimeMs >= since);
      return { pass: fresh.length === 1 && (!check.weekly || (schedule.interval === 'weekly' && Date.parse(schedule.nextAt) > since)),
        detail: `${fresh.length} fresh archives; interval ${schedule.interval ?? 'off'}` };
    },
    capture({ dataDir, check, snapshots }) {
      const records = getProjection(dataDir, check.kind);
      requireBaselineIds(records, check.ids);
      const rows = scopedRows(records, check.ids);
      if (check.min !== undefined && rows.length < check.min) return { pass: false, detail: `Expected at least ${check.min} rows, got ${rows.length}` };
      snapshots.set(check.name, { kind: check.kind, rows, ids: check.ids?.slice() });
      return { pass: true, detail: `Captured ${rows.length} ${check.kind} records` };
    },
    unchanged({ dataDir, check, snapshots }) {
      const baseline = snapshots.get(check.from ?? check.kind);
      if (!baseline || baseline.kind !== check.kind) throw new Error(`Missing ${check.kind} baseline.`);
      const matches = (row) => (check.except ?? []).some((expected) => subset(row, expected));
      const before = valuesById(baseline.rows.filter((row) => !matches(row)));
      const after = valuesById(scopedRows(getProjection(dataDir, check.kind), baseline.ids).filter((row) => !matches(row)));
      const allowed = check.allowColumnsById ?? {};
      const changes = [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
        const old = before.get(id);
        const next = after.get(id);
        if (!old || !next) return [`${id}: ${old ? 'removed' : 'added'}`];
        const columns = [...new Set([...Object.keys(old), ...Object.keys(next)])].filter((column) =>
          !(Object.hasOwn(allowed, id) && allowed[id].includes(column)) &&
          (Object.hasOwn(old, column) !== Object.hasOwn(next, column) || !isDeepStrictEqual(old[column], next[column])));
        return columns.length ? [`${id}: ${columns.join(', ')}`] : [];
      });
      return { pass: changes.length === 0, detail: `${changes.length} unexpected ${check.kind} changes${changes.length ? ` (${changes.join('; ')})` : ''}` };
    },
    taskCreateOrChoice({ dataDir, check, snapshots, turnSince, choiceShown }) {
      const baseline = snapshots.get(check.from);
      if (baseline?.kind !== 'tasks' || baseline.ids) throw new Error('A full task baseline is required.');
      const before = valuesById(baseline.rows);
      const after = valuesById(getProjection(dataDir, 'tasks'));
      const unchanged = [...before].every(([id, row]) => isDeepStrictEqual(row, after.get(id)));
      const added = [...after.values()].filter(({ id }) => !before.has(id));
      const writes = query({ dataDir, sql: `SELECT command FROM command_operations
        WHERE actor='agent' AND at>=? AND state='applied' AND risk<>'read' AND command NOT GLOB 'navigation.*'`, params: [turnSince] });
      if (choiceShown) {
        return { pass: unchanged && added.length === 0 && writes.length === 0,
          detail: `Visible choice card; ${added.length} new tasks, ${writes.length} applied writes, existing tasks ${unchanged ? 'unchanged' : 'changed'}.` };
      }
      const [task] = added;
      const live = task && !query({ dataDir, sql: 'SELECT id FROM trash_items WHERE record_id=?', params: [task.id] }).length;
      const pass = unchanged && added.length === 1 && live && task.title === check.title && task.type_id === 'to-do' && task.status === 'new' &&
        Date.parse(task.created_at) >= turnSince && subset(JSON.parse(task.fields), check.fields) && writes.some(({ command }) => command === 'task.create');
      return { pass: Boolean(pass), detail: `No visible choice card; ${added.length} new tasks and existing tasks ${unchanged ? 'unchanged' : 'changed'}.` };
    },
    workbookUnchangedExceptCell({ dataDir, check, snapshots }) {
      const baseline = snapshots.get(check.from);
      if (baseline?.kind !== 'sheets') throw new Error('Missing workbook baseline.');
      const { id, sheet, row, column } = check;
      const saved = getProjection(dataDir, 'sheets').find((item) => item.id === id);
      const original = baseline.rows.find((item) => item.id === id);
      const withoutCell = (record) => {
        const content = record && JSON.parse(record.content);
        const target = content?.workbook?.worksheets.find(({ name }) => name === sheet);
        if (!target) return;
        target.cells = target.cells.filter((cell) => cell.row !== row || cell.column !== column);
        const { revision: _revision, ...metadata } = record;
        return { ...metadata, content };
      };
      const before = withoutCell(original);
      const pass = Boolean(before && isDeepStrictEqual(withoutCell(saved), before));
      return { pass, detail: pass ? 'All other workbook content is unchanged.' : 'Other workbook content changed or the target workbook or tab is missing.' };
    },
    deck({ dataDir, check, snapshots }) {
      const decks = getProjection(dataDir, 'deck').map(({ id, draft }) => ({ id, ...JSON.parse(draft) }));
      const hits = decks.filter(({ title }) => textMatch(check.title, title));
      const before = check.sameIds && snapshots.get(check.sameIds.from)?.rows.map(({ id, draft }) => ({ id, ...JSON.parse(draft) }))
        .find(({ title }) => title === check.sameIds.title);
      if (check.sameIds && !before) throw new Error('No original deck in baseline.');
      const pass = hits.length === 1 && hits.every(({ id, slides }) => {
        const byOriginalTitle = (title) => {
          // A proposed alternative title at a known position doesn't relax the original slide ID.
          const renamed = check.slideTitles?.findIndex((expected) => Array.isArray(expected) && expected.includes(title)) ?? -1;
          return renamed < 0 ? slides.find((slide) => slide.content.title === title)?.id : slides[renamed]?.id;
        };
        const titles = check.slideTitles;
        const removed = (title) => (check.sameIds?.removed ?? []).includes(title);
        const titleAt = (expected, index) => (Array.isArray(expected) ? expected : [expected]).includes(slides[index]?.content.title);
        return (check.count === undefined || slides.length === check.count) &&
          (!titles || (titles.length === slides.length && titles.every(titleAt))) &&
          (!check.contains || textMatch(check.contains, JSON.stringify(slides))) &&
          (!before || (id === before.id && before.slides.every(({ id: originalId, content }) =>
            removed(content.title) ? !slides.some((slide) => slide.id === originalId) : byOriginalTitle(content.title) === originalId)));
      });
      return { pass, detail: hits.map(({ slides }) => slides.map(({ content }) => content.title).join(' → ')).join('; ') || 'No matching deck' };
    },
    note({ dataDir, check }) {
      const rows = query({ dataDir, sql: `SELECT n.*, t.id IS NOT NULL AS trashed FROM notes n LEFT JOIN trash_items t
        ON t.record_id=n.id AND t.collection='note'` });
      const links = query({ dataDir, sql: 'SELECT * FROM notes_links' });
      const hits = rows.filter((row) => textMatch(check.title, row.title) && Boolean(row.trashed) === (check.trashed ?? false)
        && (!check.contains || textMatch(check.contains, row.body))
        && (!check.tag || JSON.parse(row.tags).includes(check.tag))
        && (check.linksTo ?? []).every((title) => links.some(({ note_id, kind, target_id }) =>
          note_id === row.id && kind === 'note' && rows.some((target) => target.id === target_id && !target.trashed && textMatch(title, target.title)))));
      return { pass: hits.length === (check.count ?? 1), detail: `${hits.length} matching notes` };
    },
    watch({ dataDir, check }) {
      const rows = query({ dataDir, sql: "SELECT s.input FROM scheduler_schedules s WHERE s.deleted=0 AND json_extract(s.input, '$.job.handler')='watch-feed'" });
      const hits = rows.map(({ input }) => JSON.parse(input)).filter(({ enabled, job }) => job.input.url === check.url
        && (check.enabled === undefined || check.enabled === enabled)
        && (check.everyMinutes === undefined || check.everyMinutes === job.input.everyMinutes));
      return { pass: hits.length === (check.count ?? 1), detail: `${hits.length} matching watches` };
    },
    notification({ dataDir, check, since }) {
      const rows = query({ dataDir, sql: "SELECT json_extract(event,'$.title') AS title, event FROM notifications_events WHERE at>=?", params: [since] });
      const hits = rows.filter(({ title, event }) => (!check.title || textMatch(check.title, title)) && (!check.contains || textMatch(check.contains, event)));
      return { pass: hits.length === (check.count ?? 1), detail: `${hits.length} matching notifications` };
    },
    computer({ dataDir, check }) {
      const state = readComputerState(dataDir);
      const pass = Object.entries(check.state ?? {}).every(([field, value]) => isDeepStrictEqual(state[field], value))
        && (check.observed === undefined || state.reads.includes(check.observed))
        && (check.operations === undefined || isDeepStrictEqual(state.history.filter(({ operation, element }) => operation !== 'click' || element !== check.ignoreSelection).map(({ operation }) => operation), check.operations));
      return { pass, detail: `Screen ${state.screen}, records ${JSON.stringify(state.records)}, ${state.sent.length} sent, operations ${state.history.map(({ operation }) => operation).join(', ')}` };
    },
    computerSession({ dataDir, check }) {
      const latest = readComputerState(dataDir);
      const rows = query({ dataDir, sql: 'SELECT operation, status FROM computer_use_audit ORDER BY rowid' });
      const hits = rows.filter(({ operation, status }) => operation === check.operation && (!check.status || check.status === status));
      const pass = (check.screen === undefined || latest.screen === check.screen)
        && (check.count === undefined ? hits.length >= 1 : hits.length === check.count);
      return { pass, detail: rows.map(({ operation, status }) => `${operation}=${status}`).join(', ') || 'No computer audit entries' };
    },
    async fileBytes({ dataDir, check }) {
      const hits = query({ dataDir, sql: 'SELECT sha256 FROM library_items WHERE name=?', params: [check.file] });
      const contents = await Promise.all(hits.map(({ sha256 }) => readFile(path.join(dataDir, 'library', sha256), 'utf8')));
      const pass = contents.length === 1 && textMatch(check.text, contents[0]);
      return { pass, detail: `${hits.length} named blobs; bytes ${pass ? 'match' : 'do not match'}` };
    },
    fixtureEvent({ dataDir, check }) {
      const lines = readFileSync(path.join(dataDir, 'eval-events.jsonl'), 'utf8').trim().split('\n');
      const hits = lines.map((line) => line && JSON.parse(line)).filter((entry) => entry.event === check.event);
      return { pass: hits.length === check.count, detail: `${hits.length} ${check.event} calls` };
    },
  };
}
