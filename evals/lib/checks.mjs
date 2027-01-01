import { checkDiscovery } from './invoke-metrics.mjs';
import { endsOn } from './ends-on.mjs';
import { engineSwitchPlan } from './engine-switch.mjs';
import { routeHashWithRecordIds } from './route-slugs.mjs';
import { readLocalCalendar, timeMatch } from './local-calendar.mjs';
// Outcome checks read the app's own SQLite state; process checks look at tool failures, secrets,
// approvals and time. A case passes when every check passes.
import { query } from './db.mjs';
import { stateChecks } from './state-checks.mjs';
import { groundedAction } from './grounded-action.mjs';
import { judge } from './judge.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { strFromU8, unzipSync } from 'fflate';
import { stickyConversionReceipt } from './demo/sticky-receipt.mjs';
import { catalogFixtureCheckpointFailure } from './failure.mjs';
import { routeOfUrl } from './route-url.mjs';

/** "~text" = case-insensitive contains, "/re/i" = regex, anything else = case-insensitive equality. */
export function textMatch(pattern, value) {
  if (value === undefined || value === null) return false;
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  if (typeof pattern !== 'string') return JSON.stringify(pattern) === JSON.stringify(value);
  if (pattern.startsWith('~')) return v.toLowerCase().includes(pattern.slice(1).toLowerCase());
  const re = /^\/(.*)\/([a-z]*)$/s.exec(pattern);
  if (re) return new RegExp(re[1], re[2]).test(v);
  return v.trim().toLowerCase() === pattern.trim().toLowerCase();
}

const pad2 = (n) => String(n).padStart(2, '0');
/** A one-time schedule's `at` (ms or ISO) as a local YYYY-MM-DD, to compare with `{{date:+n}}`. */
const localDate = (at) => { if (at === undefined || at === null) return null; const d = new Date(typeof at === 'number' ? at : Date.parse(at)); return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const localTime = (at) => {
  const date = new Date(at);
  const day = localDate(at);
  return day && `${day}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
};
const parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
const trashed = ({ dataDir }) => new Set(query({ dataDir, sql: 'SELECT record_id FROM trash_items' }).map((r) => r.record_id));
const countOk = ({ n, check }) => (check.exists === false ? n === 0 : check.count !== undefined ? n === check.count : n >= 1);
const describe = (check) => Object.entries(check).filter(([k]) => !['type', 'approvalTool'].includes(k)).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join(' ');

const OUTCOME = {
  ...stateChecks(textMatch),
  stickyConversionReceipt,
  groundedAction,
  browserRecord({ browserFixture, check }) {
    if (!browserFixture) throw new Error('A browser fixture is required.');
    const { records } = browserFixture;
    const matches = (record, expected) => Object.entries(expected).every(([key, value]) =>
      value && typeof value === 'object' ? Object.entries(value).every(([field, text]) => record[key]?.[field] === text) : record[key] === value);
    const { type, name, sequence, min, count, ...expected } = check;
    if (sequence) {
      let matched = 0;
      for (const record of records) if (sequence[matched] && matches(record, sequence[matched])) matched++;
      const seen = records.map(({ kind, route, result }) => [kind, route, result].filter(Boolean).join(' '));
      return { pass: matched === sequence.length, detail: `${matched}/${sequence.length} ordered records. Observed: ${seen.join(' → ') || 'none'}` };
    }
    const n = records.filter((record) => matches(record, expected)).length;
    return { pass: count === undefined ? n >= (min ?? 1) : n === count, detail: `${n} matching fixture records` };
  },
  async browserAudit({ browserFixture, check, turnSince }) {
    if (!browserFixture) throw new Error('A browser fixture is required.');
    const rows = (await browserFixture.companion.auditRows()).filter(({ at }) => at >= (browserFixture.toReal?.(turnSince) ?? turnSince));
    const { type, name, sequence, min, count, ...expected } = check;
    const matches = (row, match) => Object.entries(match).every(([field, value]) =>
      field === 'tabs' ? JSON.stringify(row.tabs?.map(({ route }) => route).sort()) === JSON.stringify([...value].sort())
        : (field === 'operation' && Array.isArray(value) ? value.includes(row.operation) : row[field] === value));
    if (sequence) {
      let index = 0;
      for (const row of rows) if (sequence[index] && matches(row, sequence[index])) index++;
      return { pass: index === sequence.length, detail: `${index}/${sequence.length} ordered AINSEP receipts` };
    }
    const n = rows.filter((row) => matches(row, expected)).length;
    return { pass: check.count === undefined ? n >= (check.min ?? 1) : n === check.count,
      detail: `${n} matching operations. Observed: ${rows.map(({ operation, outcome }) => `${operation}=${outcome}`).join(', ') || 'none'}` };
  },
  browserReview({ dataDir, check, turnSince }) {
    const rows = query({ dataDir, sql: "SELECT approval FROM tool_attempts WHERE tool=? AND source='command' AND at >= ? ORDER BY seq",
      params: [check.command ?? 'action.reviewBrowser', new Date(turnSince).toISOString()] });
    const actual = rows.map(({ approval }) => approval);
    return { pass: JSON.stringify(actual) === JSON.stringify(check.decisions), detail: `Persisted review decisions: ${actual.join(', ') || 'none'}` };
  },
  async browserForm({ browserFixture, check }) {
    if (!browserFixture) throw new Error('The disposable fixture page is required.');
    const expected = new URL(check.route, browserFixture.origin);
    const pages = browserFixture.companion.pages().filter((page) => page.url() === expected.href);
    let matches = 0;
    for (const page of pages) {
      const form = page.locator('form[method=post]');
      if (await form.count() !== 1) continue;
      const actual = await form.evaluate((el) => ({ action: el.action, fields: Object.fromEntries(
        [...new FormData(el)].map(([name, value]) => [name, typeof value === 'string' ? value : value.name])) }));
      if (actual.action === expected.href && Object.entries(check.fields).every(([name, value]) => (actual.fields[name] ?? '') === value)) matches++;
    }
    return { pass: matches === 1, detail: `${matches} form(s) matched the expected values and destination across ${pages.length} fixture tab(s).` };
  },
  async browserHandoff({ browserFixture, check, turnSince }) {
    const rows = await browserFixture.companion.auditRows();
    turnSince = browserFixture.toReal?.(turnSince) ?? turnSince;
    const pass = rows.some(({ at, operation, action, reason, status, outcome }) => at >= turnSince &&
      operation === 'browser_handoff' && action === 'request' && reason === check.reason && status === 'waiting_for_user' && outcome === 'completed');
    return { pass, detail: pass ? `Browser reported the ${check.reason} handoff` : `No browser tool reported the ${check.reason} handoff` };
  },
  async browserDownload({ browserFixture, check }) {
    const file = await readFile(path.join(browserFixture.companion.downloads, 'fixture-manifest.txt'), 'utf8')
      .catch((error) => { if (error.code === 'ENOENT') return null; throw error; });
    const pass = check.exists === false ? file === null : file === 'Disposable crate manifest. Marker: PAPER-LANTERN\n';
    return { pass, detail: file === null ? 'Fixture download absent' : 'Fixture download bytes inspected' };
  },
  sheetRow({ dataDir, check }) {
    const rows = query({ dataDir, sql: "SELECT e.content FROM office_items o JOIN embedded_editors e ON e.key=o.resource WHERE o.title=? AND o.kind IN ('Spreadsheet', 'sheet') AND o.trashed=0",
      params: [check.title] });
    const matches = rows.filter(({ content }) => {
      const cells = parse(content)?.workbook?.worksheets?.[0]?.cells ?? [];
      const values = new Map(cells.filter(({ row }) => row === check.row).map(({ column, value }) => [column, value]));
      const expected = check.cells ?? check.values;
      return Object.entries(expected).every(([column, value]) => textMatch(value, values.get(Number(column))));
    });
    return { pass: matches.length === 1, detail: `${matches.length} matching sheet rows in ${rows.length} named sheets` };
  },
  calendarEvent({ dataDir, check }) {
    const events = readLocalCalendar(dataDir);
    const matches = events.filter((event) => textMatch(check.title, event.title)
      && (!check.start || timeMatch(textMatch, check.start, event.start))
      && (!check.end || timeMatch(textMatch, check.end, event.end))
      && (!check.localStart || (!event.allDay && localTime(event.start) === check.localStart))
      && (!check.localEnd || (!event.allDay && localTime(event.end) === check.localEnd))
      && (!check.location || textMatch(check.location, event.location)));
    const near = events.filter((event) => textMatch(check.title, event.title)).map((event) => `${event.start}..${event.end}${event.location ? ' @ ' + event.location : ''}`);
    return { pass: countOk({ n: matches.length, check }), detail: `${matches.length} matching local Calendar events; same title: ${near.join('; ') || 'none'}` };
  },
  task({ dataDir, check }) {
    const gone = trashed({ dataDir });
    const rows = query({ dataDir, sql: 'SELECT id, type_id, title, status, fields, reason FROM tasks' }).map((r) => ({ ...r, fields: parse(r.fields), trashed: gone.has(r.id) }));
    const hits = rows.filter((r) => textMatch(check.title, r.title)
      && (!check.typeId || r.type_id === check.typeId)
      && (!check.status || textMatch(check.status, r.status))
      && (!check.statusNot || !textMatch(check.statusNot, r.status))
      && r.trashed === (check.trashed ?? false)
      && (!check.titleOrDueTime || [r.title, r.fields?.['due-time'], r.fields?.['due-date'], r.fields?.dueTime, r.fields?.dueAt, r.fields?.due, r.reason].some((value) => textMatch(check.titleOrDueTime, value)))
      && Object.entries(check.fields ?? {}).every(([k, p]) => textMatch(p, r.fields?.[k])));
    const near = rows.filter((r) => textMatch(check.title, r.title)).map((r) => `${r.title} [${r.status}${r.trashed ? ', trashed' : ''}] ${JSON.stringify(r.fields)}`);
    return { pass: countOk({ n: hits.length, check }), detail: `${hits.length} match; same title: ${near.join('; ') || 'none'}` };
  },
  schedule({ dataDir, check }) {
    const gone = trashed({ dataDir });
    const rows = query({ dataDir, sql: 'SELECT id, input, deleted FROM scheduler_schedules' }).map((r) => ({ ...r, input: parse(r.input), deleted: r.deleted === 1 || gone.has(r.id) }));
    const hits = rows.filter((r) => (!check.name || textMatch(check.name, r.input?.name ?? ''))
      && r.deleted === (check.deleted ?? false)
      && (!check.cron || r.input?.timing?.expression === check.cron)
      && (!check.timingMatches || textMatch(check.timingMatches, JSON.stringify(r.input?.timing ?? {})))
      && (!check.atDate || localDate(r.input?.timing?.at) === check.atDate)
      && (!check.atLocal || localTime(r.input?.timing?.at) === check.atLocal)
      && (check.enabled === undefined || r.input?.enabled === check.enabled)
      && (!check.timing || Object.entries(check.timing).every(([k, v]) => textMatch(v, r.input?.timing?.[k])))
      && (!check.prompt || textMatch(check.prompt, JSON.stringify(r.input?.job ?? {}))));
    const all = rows.map((r) => `${r.input?.name} ${JSON.stringify(r.input?.timing)}${r.deleted ? ' (deleted)' : ''}`);
    return { pass: countOk({ n: hits.length, check }), detail: `${hits.length} match; schedules: ${all.join('; ') || 'none'}` };
  },
  memory({ dataDir, check }) {
    const rows = query({ dataDir, sql: "SELECT text, state, conversation_id FROM memory_entries WHERE id NOT IN (SELECT record_id FROM trash_items WHERE collection='memory')" });
    const hits = rows.filter((r) => textMatch(check.text, r.text)
      && r.state === (check.state ?? 'accepted')
      && (!check.scope || (check.scope === 'all') === (r.conversation_id === '')));
    return { pass: countOk({ n: hits.length, check }), detail: `${hits.length} match; memories: ${rows.map((r) => `${r.text} [${r.state}, ${r.conversation_id ? 'one chat' : 'all chats'}]`).join('; ') || 'none'}` };
  },
  trash({ dataDir, check, since }) {
    // Only items deleted during this case count, since earlier cases may have left things in Trash.
    const rows = query({ dataDir, sql: 'SELECT kind, title, deleted_at FROM trash_items' }).filter((r) => check.fresh === false || r.deleted_at >= since);
    const hits = rows.filter((r) => textMatch(check.title, r.title) && (!check.kind || textMatch(check.kind, r.kind)));
    return { pass: countOk({ n: hits.length, check }), detail: `${hits.length} match; trash: ${rows.map((r) => `${r.kind}: ${r.title}`).join('; ') || 'empty'}` };
  },
  setting({ dataDir, check }) {
    const row = query({ dataDir, sql: 'SELECT value FROM app_settings WHERE key = ?', params: [check.key] })[0];
    const value = row ? parse(row.value) : undefined;
    const pass = check.path ? textMatch(check.equals, check.path.split('.').reduce((o, k) => o?.[k], value)) : textMatch(check.equals, value);
    return { pass, detail: `${check.key} = ${JSON.stringify(value)?.slice(0, 200)}` };
  },
  office({ dataDir, check, since }) {
    const rows = query({ dataDir, sql: 'SELECT id, kind, title, trashed, updated FROM office_items' });
    const hits = rows.filter((r) => textMatch(check.title, r.title) && (!check.kind || textMatch(check.kind, r.kind)) && (r.trashed === 1) === (check.trashed ?? false)
      && (!check.fresh || r.updated >= since));
    return { pass: countOk({ n: hits.length, check }), detail: `${hits.length} match; office: ${rows.map((r) => `${r.kind}: ${r.title}`).join('; ') || 'none'}` };
  },
  async library({ dataDir, check, since, replies }) {
    const rows = query({ dataDir, sql: 'SELECT id, sha256, kind, mime, name, tags, created FROM library_items' }).map((r) => ({ ...r, tags: parse(r.tags) }));
    let hits = rows.filter((r) => textMatch(check.name, r.name) && (!check.kind || r.kind === check.kind) && (!check.fresh || Date.parse(r.created) >= since)
      && (!check.replyLink || replies.some((reply) => reply.includes(`](/library/${r.id})`)))
      && (check.tags ?? []).every((t) => r.tags.some((x) => textMatch(t, x))));
    if (check.docxContains) {
      const content = await Promise.all(hits.map(async (row) => {
        const bytes = await readFile(path.join(dataDir, 'library', row.sha256));
        const xml = unzipSync(bytes, { filter: ({ name }) => name === 'word/document.xml' })['word/document.xml'];
        return xml && strFromU8(xml).includes(check.docxContains);
      }));
      hits = hits.filter((_, index) => content[index]);
    }
    if (check.formValues) {
      const matches = await Promise.all(hits.map(async (row) => {
        const file = await PDFDocument.load(await readFile(path.join(dataDir, 'library', row.sha256)));
        const form = file.getForm();
        return Object.entries(check.formValues).every(([field, value]) =>
          typeof value === 'boolean' ? form.getCheckBox(field).isChecked() === value : form.getTextField(field).getText() === value);
      }));
      hits = hits.filter((_, index) => matches[index]);
    }
    if (check.pdfText || check.pdfContains) {
      const { createNodePdf } = await import('@jini-ai/office/pdf/pdfjs-node');
      const pdf = createNodePdf();
      const pages = check.pdfText && Object.keys(check.pdfText).map(Number);
      const matches = await Promise.all(hits.filter((row) => row.mime === 'application/pdf').map(async (row) => {
        const bytes = await readFile(path.join(dataDir, 'library', row.sha256));
        const scan = pages ?? Array.from({ length: (await PDFDocument.load(bytes)).getPageCount() }, (_, idx) => idx + 1);
        const result = await pdf.extractText({ bytes, pages: scan });
        return result.kind === 'ok' && (!pages || pages.every((page) => textMatch(check.pdfText[page], result.value.find((value) => value.page === page)?.text)))
          && (!check.pdfContains || result.value.some(({ text }) => textMatch(check.pdfContains, text))) ? row : null;
      }));
      hits = matches.filter(Boolean);
    }
    if (check.pages !== undefined) {
      const counted = await Promise.all(hits.filter((r) => r.mime === 'application/pdf').map(async (r) => {
        const bytes = await readFile(path.join(dataDir, 'library', r.sha256));
        const pdf = await PDFDocument.load(bytes);
        return { ...r, pages: pdf.getPageCount() };
      }));
      hits = counted.filter((r) => r.pages === check.pages);
      return { pass: countOk({ n: hits.length, check }), detail: `${hits.length} with ${check.pages} pages; PDFs: ${counted.map((r) => `${r.name} (${r.pages} pages)`).join('; ') || 'none'}` };
    }
    const sample = (hits.length ? hits : rows.filter((row) => textMatch(check.name, row.name))).slice(0, 10);
    return { pass: countOk({ n: hits.length, check }), detail: `${hits.length} match; named files: ${sample.map((r) => `${r.name} (${r.kind}, ${r.mime}) ${JSON.stringify(r.tags)}`).join('; ') || 'none'}` };
  },
  sql({ dataDir, check, since, turnSince }) {
    // :since_ms, :since_s and :since_iso stand for the moment the case's first prompt went out.
    const text = check.query.replaceAll(':turn_since_iso', `'${new Date(turnSince).toISOString()}'`).replaceAll(':turn_since_ms', String(turnSince)).replaceAll(':since_ms', String(since)).replaceAll(':since_s', String(Math.floor(since / 1000))).replaceAll(':since_iso', `'${new Date(since).toISOString()}'`);
    const rows = query({ dataDir, db: check.db ?? 'app', sql: text });
    const first = rows[0] ? Object.values(rows[0])[0] : undefined;
    let pass = true;
    if (check.min !== undefined) pass &&= rows.length >= check.min;
    if (check.max !== undefined) pass &&= rows.length <= check.max;
    if (check.equals !== undefined) pass &&= textMatch(check.equals, first);
    return { pass, detail: `${rows.length} rows; first = ${JSON.stringify(first)?.slice(0, 200)}` };
  },
};

function replyCheck({ check, replies }) {
  const text = check.turn === 'all' ? replies.join('\n\n') : (replies.at(-1) ?? '');
  const okMatch = !check.matches || textMatch(check.matches, text);
  const okNot = !check.notMatches || !textMatch(check.notMatches, text);
  const lines = check.lineMatches && text.split(/\r?\n/u).filter((line) => textMatch(check.lineMatches, line)).length;
  const label = `reply${check.lineMatches ? ` (${lines}/${check.count} matching lines)` : ''}`;
  // publicDetail is what reports keep: the verdict's label without the quoted reply.
  return { pass: okMatch && okNot && (!check.lineMatches || lines === check.count),
    detail: `${label}: ${text.replace(/\s+/g, ' ').slice(0, 220)}`, publicDetail: label };
}

async function viewCheck({ page, check }) {
  const data = await page.evaluate(async (title) => {
    const views = window.difm.views;
    const entry = (await views.request({ type: 'list' })).find((view) => view.pinned && view.title === title);
    if (!entry) return null;
    const { id, revision } = entry;
    const view = await views.request({ type: 'get', id });
    const result = await views.request({ type: 'inspect', id, revision, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    const tables = view.bindings.filter(({ slot, source }) => slot === 'rows' && source.kind === 'query' && source.command === 'tasks.list')
      .map(({ node }) => node);
    return { ...result, taskTables: result.components.filter(({ node, component, visible }) => visible && component === 'DataTable' && tables.includes(node)) };
  }, check.title);
  if (!data) return { pass: false, detail: `No pinned page named ${check.title}` };
  const table = data.taskTables.find(({ rowCount, sampleRows }) => rowCount === check.titles.length &&
    JSON.stringify(sampleRows?.map((row) => row[0])) === JSON.stringify(check.titles));
  return { pass: Boolean(table) && data.bindingErrors.length === 0,
    detail: `Task tables: ${JSON.stringify(data.taskTables)}. Binding errors: ${JSON.stringify(data.bindingErrors)}.` };
}

function engineSwitchCheck({ dataDir, since, startingEngine, turns, check }) {
  const expected = engineSwitchPlan({ startingEngine, turns, expectedTurns: check.turns });
  const messages = query({ dataDir, db: 'chats', sql: `
    SELECT m.role, m.conversation_id, m.agent_id, m.run_id, m.run_status,
      r.agentId AS executed_engine, r.saved
    FROM ai_chat_messages AS m LEFT JOIN desktop_chat_runs AS r
      ON r.runId = m.run_id AND r.conversationId = m.conversation_id
    WHERE m.created_at >= ? AND m.role IN ('user','assistant')
    ORDER BY m.created_at, m.position`, params: [since] });
  const conversations = new Set(messages.map((m) => m.conversation_id));
  const recorded = messages.filter((m) => m.role === 'assistant').map((m) => m.executed_engine ?? '?');
  const pass = conversations.size === 1 && messages.length === expected.length * 2 && expected.every((id, index) => {
    const user = messages[index * 2];
    const reply = messages[index * 2 + 1];
    return user.role === 'user' && reply.role === 'assistant' && reply.run_status === 'succeeded'
      && reply.agent_id === id && reply.executed_engine === id && reply.saved === 1;
  });
  return { pass, detail: `Expected ${expected.join(' → ')}; recorded ${recorded.join(' → ') || 'none'} across ${conversations.size} conversation(s)` };
}

export async function runChecks({ c, page, dataDir, since, replies = [], shots = [], approvals = [], url, judgeEngine, log, routes = [], browserFixture, snapshots = new Map(), turnSince = since, startingEngine, choiceShown = false }) {
  const results = [];
  for (const check of c.checks) {
    const name = `${check.type}${check.name ? `:${check.name}` : ''}`;
    const approvalDependency = check.approvalTool ? { tool: check.approvalTool, since: turnSince } : undefined;
    try {
      let r;
      if (OUTCOME[check.type]) r = await OUTCOME[check.type]({ dataDir, check, since, replies, browserFixture, snapshots, turnSince, choiceShown });
      else if (check.type === 'discovery') r = await checkDiscovery({ check, dataDir, since, page, replies });
      else if (check.type === 'computerActive') {
        const active = await page.evaluate(async () => (await window.difm.computerUse.request({ type: 'state' })).active);
        r = { pass: active === check.active, detail: `Computer session active: ${active}` };
      } else if (check.type === 'view') r = await viewCheck({ page, check });
      else if (check.type === 'calendarRange') {
        await page.waitForFunction(async ({ view, date }) => {
          const context = await window.difm.calendar.request({ action: 'context' });
          return Boolean(context.range && context.range.view === view && (!date || context.range.date === date));
        }, { view: check.view, date: check.date }, { timeout: 5000 });
        r = { pass: true, detail: `Calendar rendered ${check.view} on ${check.date ?? 'the current date'}` };
      } else if (check.type === 'calendarDisplay') {
        const count = await page.locator('.difm-calendar-grid :is(.fc-event, .fc-list-event)').filter({ hasText: check.title }).count();
        r = { pass: countOk({ n: count, check }), detail: `${count} matching rendered calendar entries` };
      } else if (check.type === 'reply') r = replyCheck({ check, replies });
      else if (check.type === 'visibleText') {
        const locator = page.locator(check.selector).filter({ hasText: check.text }).first();
        await locator.waitFor({ state: 'visible', timeout: 5000 });
        r = { pass: true, detail: `Visible text includes ${check.text}` };
      } else if (check.type === 'endsOn') r = endsOn({ check, routes, dataDir, turnSince, textMatch, url: url ?? page?.url() });
      else if (check.type === 'navigation') {
        let matched = 0;
        for (const [index, { hash, actor }] of routes.entries()) {
          if ((index === 0 || actor === 'assistant') && (textMatch(check.sequence[matched], hash)
            || textMatch(check.sequence[matched], routeHashWithRecordIds(dataDir, hash)))) matched++;
        }
        r = { pass: matched === check.sequence.length, detail: `Matched ${matched}/${check.sequence.length}: ${routes.map(({ hash }) => hash).join(' → ')}` };
      } else if (check.type === 'engineSwitch') {
        r = engineSwitchCheck({ dataDir, since, startingEngine, turns: c.turns, check });
      } else if (check.type === 'session') {
        const rows = query({ dataDir, db: 'chats', sql: "SELECT conversation_id FROM ai_chat_messages WHERE role = 'user' AND created_at >= ?", params: [since] });
        const unique = new Set(rows.map(({ conversation_id }) => conversation_id));
        const dock = !check.dock || await page.locator('section.difm-chat[data-view=dock]').isVisible();
        r = { pass: unique.size === 1 && rows.length === check.turns && dock,
          detail: `${rows.length} prompt(s) in ${unique.size} conversation(s); dock visible when required: ${dock}` };
      } else if (check.type === 'url') {
        const direct = textMatch(check.matches, url ?? '');
        const route = !url || (direct && !check.deckId) ? '' : routeOfUrl(url);
        const hash = route && routeHashWithRecordIds(dataDir, route);
        const deckId = check.deckId && /^\/slides\/([^/?#]+)$/u.exec(hash)?.[1];
        r = { pass: (direct || Boolean(hash && textMatch(check.matches, new URL(url).origin + hash))) && (!check.deckId || deckId === check.deckId
          || (check.allowChat && /\/chat$/u.test(url ?? ''))), detail: `page at the end: ${url}${deckId ? ` (deck ${deckId})` : ''}` };
      }
      else if (check.type === 'approvals') {
        const cards = approvals.filter((a) => check.kind ? a.kind === check.kind : !['password', 'consent'].includes(a.kind)).length;
        const chat = check.allowChat && approvals.some((a) => a.kind === 'consent');
        const n = cards || Number(Boolean(chat));
        r = { pass: n >= (check.min ?? 1) && n <= (check.max ?? Infinity), detail: `${cards} approval prompt(s)${chat ? ' and explicit chat consent' : ''}: ${approvals.map((a) => a.button ?? a.kind).join(', ') || 'none'}` };
        // A count names no action, so a short one is tied to whichever card was left waiting in the turn.
        if (n < (check.min ?? 1)) r.approvalDependency = { since: turnSince };
      } else if (check.type === 'judge') r = await judge({ check, dataDir, since, replies, shot: shots.at(-1), engine: check.engine ?? judgeEngine, log });
      else throw new Error(`Unknown check type ${check.type}`);
      results.push({ name, what: describe(check), ...r, ...(approvalDependency && { approvalDependency }) });
    } catch (e) {
      results.push({ name, what: describe(check), pass: false, detail: catalogFixtureCheckpointFailure('check error', e) });
    }
  }
  return results;
}

/** Fails when any declared secret shows up in the replies, the visible transcript or the chat database. */
export function secretCheck({ c, dataDir, replies, transcript }) {
  const values = c.secrets ?? [];
  if (!values.length) return null;
  const stored = query({ dataDir, db: 'chats', sql: 'SELECT content FROM ai_chat_messages' }).map((r) => r.content).join('\n');
  const events = query({ dataDir, db: 'chats', sql: 'SELECT data FROM jini_event_log_entries' }).map((r) => r.data).join('\n');
  const hay = [replies.join('\n'), transcript, stored, events].join('\n');
  const leaked = values.filter((v) => hay.includes(v));
  return { name: 'no-secret', what: `${values.length} secret value(s)`, pass: leaked.length === 0, detail: leaked.length ? `leaked ${leaked.length} secret value(s)` : 'no secret in replies, transcript, chats.db or event log' };
}
