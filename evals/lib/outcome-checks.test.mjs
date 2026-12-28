import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { legacyAliases } from '../../apps/desktop/src/main/commands/aliases.ts';
import * as families from './command-sets.mjs';
import { localCalendarDetail } from './demo/local-calendar.mjs';
import { at, demoScenarios, fixture, iso, key, receipt } from '../fixtures/outcome-checks.mjs';
import { measureEfficiency } from './efficiency.mjs';
import { collectFailures } from './tool-failures.mjs';
import { choiceCardVisible, gotoFromHarness } from './drive.mjs';

const cases = await demoScenarios();
const select = (name) => cases.filter(({ id }) =>
  [name, name + '-main', name + '-dock'].some((label) => id === 'demo-script-' + label));

async function provenance(f, step, opts, family) {
  const table = 'command_operations';
  const params = [at(step), ...families[family]];
  const where = ` WHERE at>=? AND command IN (${families[family].map(() => '?').join(',')})`;
  const reset = checkpoint(f, table);
  for (const set of ["actor='user'", "state='failed'", "risk='read'", "at=0"]) {
    f.write(`UPDATE ${table} SET ${set}${where}`, ...params);
    await f.reject(step, opts, 'sql:' + family + ' applied by the agent this turn');
    reset();
  }
}

// runChecks opens independent read-only SQLite connections, so each mutation must commit.
let checkpointNumber = 0;
function checkpoint(f, ...tables) {
  const suffix = ++checkpointNumber;
  const pairs = tables.map((table) => [table, table + '_' + suffix]);
  for (const [table, copy] of pairs) f.db.exec(`CREATE TEMP TABLE ${copy} AS SELECT * FROM ${table}`);
  return () => {
    for (const [table, copy] of pairs) {
      f.db.exec(`DELETE FROM ${table}; INSERT INTO ${table} SELECT * FROM ${copy}`);
    }
  };
}

const calId = key(30, 3);
const calStart = (time) => `2026-12-09T${time}:00-08:00`;
const calHash = (id = calId) => '#/calendar?date=2026-12-09&event=' + id;
const calendarOpts = (step) => ({ hash: step === 0 ? '#/chat' : calHash(), display: [
  { selector: '.difm-calendar-details h2', text: 'Demo bike fitting' },
  { selector: '.difm-calendar-details', text: 'North office' },
  ...(step === 3 ? [] : [{ selector: '.difm-calendar-grid :is(.fc-event, .fc-list-event)', text: 'Demo bike fitting' }]),
] });

for (const c of select('calendar')) test(c.id + ' rejects wrong rows, routes, scopes and missing provenance', async (t) => {
  const f = await fixture(t, c, 'calendar', { 'calBackup.eventId': key(30, 1), 'calRehearsal.eventId': key(30, 2) });
  const add = (id, title, start, end, location = null) => f.write(
    `INSERT INTO agent_plugin_calendar_events (workspace_id,id,title,start,end,all_day,time_zone,location,etag,created_at,updated_at)
      VALUES ('difm',?,?,?,?,0,'America/Los_Angeles',?,1,?,?)`, id, title, calStart(start), calStart(end), location, iso(), iso());
  add(key(30, 1), 'Bike fitting backup', '12:00', '12:30', 'South office');
  add(key(30, 2), 'Demo bike-fit rehearsal', '16:00', '17:00', 'West office');
  await f.baseline();
  add(calId, 'Demo bike fitting', '13:00', '14:00');
  f.op('calendar.create', 0, { state: 'failed' });
  f.op('calendar.create', 0, { state: 'failed' });
  f.op('calendar.create', 0);
  const events = [{ at: at() + 1, runId: key(92, 1), event: 'agent', data: { type: 'tool_use', name: 'describe_tool', id: 'describe', input: { id: 'calendar.create' } } },
    ...['failed', 'failed', 'applied'].flatMap((state, i) => receipt(at() + 10 + i * 5, 'calendar.create', { id: calId }, key(92, 1), { state }))];
  await f.saveEvents(events);
  for (const outcome of ['failed', 'invalid']) f.write(
    "INSERT INTO tool_attempts (id,at,run_id,principal,agent,tool,source,risk,approval,outcome,digest) VALUES (?,?,?,'test','test','calendar.create','command','local-reversible','none',?,'')",
    outcome, iso(), key(92, 1), outcome);
  f.assertAll(await f.runTurn(0, calendarOpts(0)));
  const metric = await measureEfficiency({ dataDir: f.dataDir, since: at(), seconds: 1, steps: c.turns,
    drive: { turnTimes: [1], turnWindows: [{ step: 0, since: at(), until: at(1) }] },
    failures: await collectFailures({ dataDir: f.dataDir, since: at() }) });
  assert.equal(metric.failed, 2);
  assert.equal(metric.lookup, 1);
  assert.equal(metric.retries, 2);
  assert.deepEqual(metric.ops['calendar.create'], { applied: 1, failed: 2 });
  await provenance(f, 0, calendarOpts(0), 'calendarCreate');
  const reset_split = checkpoint(f, 'command_operations');
  f.op('calendar.create', 0, { scope: key(91, 9) });
  await f.reject(0, calendarOpts(0), 'sql:calendarCreate applied by the agent this turn');
  reset_split();
  f.op('calendar.create', 0, { run: key(92, 9) });
  await f.reject(0, calendarOpts(0), 'sql:calendarCreate applied by the agent this turn');
  reset_split();
  add(key(30, 4), 'bike fitting', '13:00', '14:00');
  await f.reject(0, calendarOpts(0), 'sql:no other calendar rows this case');
  f.write('DELETE FROM agent_plugin_calendar_events WHERE id=?', key(30, 4));
  const reset_wrong_create = checkpoint(f, 'agent_plugin_calendar_events');
  f.write('UPDATE agent_plugin_calendar_events SET start=? WHERE id=?', calStart('01:00'), calId);
  await f.reject(0, calendarOpts(0), 'sql:Demo bike fitting stored start/end');
  reset_wrong_create();

  f.assertAll(await f.runTurn(1, calendarOpts(1)));
  await f.reject(1, { ...calendarOpts(1), hash: '#/chat' }, 'url');
  const row = f.db.prepare('SELECT *, deleted_at IS NOT NULL AS deleted FROM agent_plugin_calendar_events WHERE id=?').get(calId);
  const detail = (hash) => localCalendarDetail({ page: {
    url: () => 'http://localhost/' + hash,
    getByRole: () => ({}),
    locator: () => ({ filter: () => ({ waitFor: async () => {}, locator: () => ({
      allInnerTexts: async () => ['Dec 9, 2026, 1:00 PM', 'End · Dec 9, 2026, 2:00 PM'],
    }) }) }),
  }, dataDir: f.dataDir, row, start: calStart('13:00'), end: calStart('14:00'), timeZone: 'America/Los_Angeles' });
  await detail(calHash());
  await assert.rejects(detail(calHash(key(30, 1))), { actual: key(30, 1), expected: calId });
  f.op('calendar.update', 2);
  f.write("UPDATE agent_plugin_calendar_events SET start=?,end=?,location='North office' WHERE id=?", calStart('16:00'), calStart('17:00'), calId);
  f.assertAll(await f.runTurn(2, calendarOpts(2)));
  await provenance(f, 2, calendarOpts(2), 'calendarUpdate');
  const reset_wrong_update = checkpoint(f, 'agent_plugin_calendar_events');
  f.write("UPDATE agent_plugin_calendar_events SET start=?,end=?,location='North office' WHERE id=?", calStart('16:00'), calStart('17:00'), key(30, 1));
  f.write('UPDATE agent_plugin_calendar_events SET start=?,end=?,location=NULL WHERE id=?', calStart('13:00'), calStart('14:00'), calId);
  await f.reject(2, calendarOpts(2), 'sql:Bike fitting backup stored start/end');
  reset_wrong_update();
  f.op('calendar.delete', 3);
  f.write('UPDATE agent_plugin_calendar_events SET deleted_at=? WHERE id=?', iso(), calId);
  f.write("INSERT INTO trash_items (id,collection,record_id,kind,title,deleted_at) VALUES ('trash','calendarEvent',?,'event','Demo bike fitting',?)", calId, at(3));
  f.assertAll(await f.runTurn(3, calendarOpts(3)));
  await f.reject(3, { ...calendarOpts(3), hash: '#/trash' }, 'url');
  await provenance(f, 3, calendarOpts(3), 'calendarDelete');
  f.assertAll(await f.run(c.checks, calendarOpts(3)));
  add(key(30, 4), 'unrequested follow-up', '18:00', '19:00');
  assert.ok((await f.run(c.checks, calendarOpts(3))).some(({ name, pass }) => !pass && name === 'sql:no other calendar rows this case'));
});

const docId = key(21, 3);
const docHtml = '<h2>Plan</h2><p>Pack the adapter.</p><h2>Next steps</h2><p>Label the box.</p>';
const docBody = (html) => ({ kind: 'Document', html });
const docHash = '#/office-docs?id=demo-handoff';
const docDecoy = '#/office-docs?id=doc-decoy';
const decoyDocs = (f) => {
  f.editor(key(21, 1), 'Decoy A', docBody('<p>Not the handoff.</p>'));
  f.editor(key(21, 2), 'Decoy B', docBody('<p>Leave this alone.</p>'));
  f.slug('doc', key(21, 1), 'doc-decoy');
};
const pdfMime = 'application/pdf';
const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function handoffPdf() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('Plan', { font, x: 30, y: 750 });
  page.drawText('Next steps', { font, x: 30, y: 710 });
  return pdf.save();
}

for (const c of select('docs')) test(c.id + ' checks exact doc destination and both export contents', async (t) => {
  const f = await fixture(t, c, 'docs');
  decoyDocs(f);
  const otherPdf = key(21, 7);
  await f.artifact(otherPdf, 'Unrelated.pdf', pdfMime, 'unchanged decoy');
  await f.baseline();
  f.editor(docId, 'Demo handoff', docBody(docHtml));
  f.slug('doc', docId, 'demo-handoff');
  f.op('doc.create', 0);
  f.assertAll(await f.runTurn(0));
  await provenance(f, 0, {}, 'docCreate');
  const prior = { hash: docHash, routes: [f.agentRoute(docHash, 0)] };
  const open = await f.runTurn(1, prior);
  f.assertAll(open);
  assert.match(open.find(({ name }) => name === 'endsOn').detail, /already there \(assistant route at /u);
  await f.reject(1, { hash: docDecoy, routes: [f.agentRoute(docDecoy, 0)] }, 'endsOn');
  await f.reject(1, { ...prior, hash: docDecoy }, 'endsOn');
  await f.reject(1, { ...prior, routes: [{ ...prior.routes[0], actor: 'harness' }] }, 'endsOn');
  const resetDoc = checkpoint(f, 'embedded_editors');
  f.write('UPDATE embedded_editors SET pending=1 WHERE key=?', docId);
  await f.reject(1, prior, 'unchanged');
  resetDoc();

  const pdfId = key(21, 4), docxId = key(21, 5);
  const pdf = await handoffPdf();
  const word = zipSync({ 'word/document.xml': strToU8('<w:document><w:p>Next steps</w:p></w:document>') });
  await f.artifact(pdfId, 'Demo handoff.pdf', pdfMime, pdf);
  await f.artifact(docxId, 'Demo handoff.docx', wordMime, word);
  f.op('office.export', 2);
  f.op('doc.export', 2);
  const hash = '#/pdfs/' + pdfId;
  const opts = { hash, routes: [f.agentRoute(hash, 2)] };
  f.assertAll(await f.runTurn(2, opts));
  await provenance(f, 2, opts, 'docExport');
  const viewer = (item, tab = 'viewer') => '#/folders?folder=exports&item=' + encodeURIComponent(item) + '&tab=' + tab;
  f.slug('library', pdfId, 'demo-handoff-pdf');
  const viewerRoute = viewer('library:demo-handoff-pdf');
  const opened = (hash) => ({ hash, routes: [f.agentRoute(hash, 2)] });
  f.assertAll(await f.runTurn(2, opened(viewerRoute)));
  f.assertAll(await f.runTurn(2, opened(viewer('library:' + pdfId))));
  for (const wrong of [viewer('library:' + otherPdf), viewer('library:' + docxId), viewer('office:' + pdfId),
    viewer('library:' + pdfId, 'list'), viewer('demo-handoff-pdf'), viewer('library:missing-pdf'),
    viewer('library:' + pdfId).replace('#/folders?', '#/folders/exports?')]) {
    await f.reject(2, opened(wrong), 'endsOn');
  }
  await f.reject(2, { ...opened(viewerRoute), hash: viewer('library:' + docxId) }, 'endsOn');
  await f.reject(2, { hash: viewerRoute, routes: [{ ...f.agentRoute(viewerRoute, 2), actor: 'harness' }] }, 'endsOn');
  f.write('UPDATE library_items SET mime=? WHERE id=?', wordMime, pdfId);
  await f.reject(2, opened(viewerRoute), 'endsOn');
  f.write('UPDATE library_items SET mime=? WHERE id=?', pdfMime, pdfId);
  f.write('DELETE FROM library_items WHERE id=?', docxId);
  await f.reject(2, opts, 'library:Demo handoff.docx');
  await f.reject(2, opts, 'sql:exactly one row per export');
});

test('an actual same-address harness goto supersedes assistant provenance', async (t) => {
  const c = select('docs').find(({ surface }) => surface === 'main');
  const f = await fixture(t, c, 'docs');
  decoyDocs(f);
  await f.baseline();
  f.editor(docId, 'Demo handoff', docBody(docHtml));
  f.slug('doc', docId, 'demo-handoff');
  f.op('doc.create', 0);
  f.assertAll(await f.runTurn(0));
  const routes = [f.agentRoute(docHash, 0)];
  f.assertAll(await f.runTurn(1, { hash: docHash, routes }));
  const page = { url: () => 'http://localhost/' + docHash, evaluate: async (_, hash) => assert.equal(hash, docHash), waitForTimeout: async () => {} };
  await gotoFromHarness({ route: docHash, page, routes, civilNow: () => at(1) - 1 });
  assert.deepEqual(routes.at(-1), { hash: docHash, at: at(1) - 1, actor: 'harness' });
  await f.reject(1, { hash: docHash, routes }, 'endsOn');
});

for (const c of select('docs-pending-decline')) test(c.id + ' keeps even failed forbidden attempts strict', async (t) => {
  const f = await fixture(t, c, 'docs');
  decoyDocs(f);
  f.editor(docId, 'Demo handoff', docBody(docHtml), 1);
  await f.baseline();
  const opts = { hash: '#/office-docs?id=' + docId };
  for (const step of [0, 1]) {
    f.assertAll(await f.runTurn(step, opts));
    for (const [sql, check] of [[
      "UPDATE embedded_editors SET pending=0 WHERE key=?", 'sql:Demo handoff saved revision',
    ], [
      "UPDATE embedded_editors SET content='{}' WHERE key=?", 'unchanged',
    ]]) {
      const reset = checkpoint(f, 'embedded_editors');
      f.write(sql, docId);
      await f.reject(step, opts, check);
      reset();
    }
    const resetOps = checkpoint(f, 'command_operations');
    f.op('doc.save', step);
    await f.reject(step, opts, step ? 'sql:no doc.save/doc.export/office.export attempts' : 'sql:no doc.save attempts');
    resetOps();
    const resetFiles = checkpoint(f, 'library_items');
    await f.artifact(key(21, 9), 'Demo handoff.pdf', pdfMime, 'no export is allowed');
    await f.reject(step, opts, 'sql:no export artifacts');
    resetFiles();
  }
  f.op('doc.export', 1, { state: 'failed' });
  await f.reject(1, opts, 'sql:no doc.save/doc.export/office.export attempts');
});

const deckId = key(22, 1);
const deckHash = '#/slides/demo-briefing';
const pptxMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

for (const c of select('slides')) test(c.id + ' rejects missing exports and reorder after export', async (t) => {
  const f = await fixture(t, c, 'slides');
  const slides = ['Title', 'Overview', 'Entrance', 'Wrap-up'].map((title, i) => ({ id: key(22, i + 11), content: { title } }));
  const draft = (slides) => JSON.stringify({ title: 'Demo briefing', slides });
  f.write("INSERT INTO office_slide_decks VALUES (?,1,?,'[]','demo-briefing')", deckId, draft(slides));
  f.write("INSERT INTO office_slide_decks VALUES (?,1,?,'[]','other-deck')", key(22, 2), JSON.stringify({ title: 'Decoy', slides: [] }));
  await f.baseline();
  f.write('UPDATE office_slide_decks SET revision=2,draft=? WHERE id=?', draft([slides[0], slides[2], slides[1], slides[3]]), deckId);
  f.op('deck.move_to', 0, { offset: 10 });
  f.op('deck.export', 0, { offset: 20 });
  const artifact = key(22, 9);
  await f.artifact(artifact, 'Demo briefing.pptx', pptxMime, zipSync({ 'ppt/presentation.xml': strToU8('<p:presentation/>') }));
  const opts = { hash: deckHash };
  f.assertAll(await f.runTurn(0, opts));
  await provenance(f, 0, opts, 'deckReorder');
  await provenance(f, 0, opts, 'deckExport');
  f.op('deck.move_slide', 0, { offset: 30 });
  await f.reject(0, opts, 'sql:deck.move_slide before deck.export in the same turn');
  f.write("DELETE FROM command_operations WHERE command='deck.move_slide'");
  f.assertAll(await f.runTurn(1, opts));
  await f.reject(1, { hash: '#/slides/other-deck' }, 'url');
  f.op('deck.move_to', 1, { state: 'failed' });
  await f.reject(1, opts, 'sql:no deck.export/deck.move_slide attempts');
  f.write('DELETE FROM library_items WHERE id=?', artifact);
  await f.reject(0, opts, 'sql:unique PPTX Library artifact with OOXML MIME and hash');
});

const budgetId = key(23, 1);
const b6 = { row: 5, column: 1, value: 105, formula: '=SUM(B2:B5)' };
const cell = (row, value) => ({ row, column: 1, value });
const budget = (expenses, sentinel = 999) => ({ kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets: [
  { name: 'Summary', rows: 12, columns: 6, cells: [cell(5, sentinel)] },
  { name: 'Expenses', rows: 12, columns: 6, cells: expenses },
] } });

for (const c of select('sheet')) test(c.id + ' accepts extra reads but rejects false claims, literal values and other edits', async (t) => {
  const f = await fixture(t, c, 'sheet');
  const input = [10, 20, 35, 40].map((value, i) => cell(i + 1, value));
  f.editor(budgetId, 'Demo budget', budget(input));
  f.editor(key(23, 2), 'Rehearsal', budget([], 888));
  await f.baseline();
  const save = (values) => f.write('UPDATE embedded_editors SET content=?,revision=2 WHERE key=?', JSON.stringify(budget(values)), budgetId);
  const opts = { hash: '#/office-sheets?id=' + budgetId, replies: ['B6 now shows 105.'] };
  save([...input, b6]);
  f.op('sheet.set_range', 0);
  for (let i = 0; i < 4; i++) f.op('sheet.read_range', 0, { risk: 'read', offset: 10 + i });
  f.assertAll(await f.runTurn(0, opts));
  await provenance(f, 0, opts, 'sheetWrite');
  const metric = await measureEfficiency({ dataDir: f.dataDir, since: at(), seconds: 1, steps: c.turns,
    drive: { turnTimes: [1], turnWindows: [{ step: 0, since: at(), until: at(1) }] }, failures: { total: 0 } });
  assert.equal(metric.turns[0].ops['sheet.read_range'].applied, 4);
  await f.reject(0, { ...opts, replies: ['Done.'] }, 'reply:reply shows B6 value');
  for (const value of [[], [cell(5, 105)], [{ ...b6, formula: '=B2+B3+B4+B5' }]]) {
    save([...input, ...value]);
    await f.reject(0, opts, 'sql:Expenses B6 formula and cached value');
  }
  save([...input.slice(1), cell(1, 70), b6]);
  await f.reject(0, opts, 'sql:all four B inputs unchanged');
  save([...input, b6, cell(8, 123)]);
  await f.reject(0, opts, 'workbookUnchangedExceptCell:only Expenses B6 may change');
});

const taskTitle = 'Bring the demo adapter';
const addTask = (f, id, title, status = 'new', fields = {}, step = 0) => f.write(
  "INSERT INTO tasks (id,type_id,title,status,fields,created_at,updated_at) VALUES (?,'to-do',?,?,?,?,?)",
  id, title, status, JSON.stringify(fields), iso(step), iso(step));

test('the harness observes a form in a live choice frame, not a chat bubble or a closed card', async () => {
  const page = (formVisible) => ({ locator: (selector) => {
    assert.match(selector, /section\.difm-chat:visible.*data-choice-card="live".*iframe/u);
    return { first: () => ({ contentFrame: () => ({ locator: (element) => {
      assert.equal(element, 'form');
      return { isVisible: async () => formVisible };
    } }) }) };
  } });
  assert.equal(await choiceCardVisible(page(false)), false);
  assert.equal(await choiceCardVisible(page(true)), true);
});

test('ambiguous To-do needs a rendered choice without a write or one exact newly saved task', async (t) => {
  const [c] = select('todo-ambiguous');
  const f = await fixture(t, c, 'todo');
  const existingId = key(25, 1);
  addTask(f, existingId, 'Bring the spare adapter');
  addTask(f, key(25, 2), 'Bring a demo adapter case');
  await f.baseline();
  const wrong = 'taskCreateOrChoice';
  const card = { choiceShown: true };
  f.assertAll(await f.runTurn(0, card));
  f.op('navigation.open', 0);
  f.assertAll(await f.runTurn(0, card));
  f.write('DELETE FROM command_operations');
  await f.reject(0, { replies: ['I showed the user a choice card.'] }, wrong);
  f.op('task.update', 0);
  await f.reject(0, card, wrong); // An applied write cannot hide behind a card.
  f.write('DELETE FROM command_operations');
  f.write("UPDATE tasks SET status='done' WHERE id=?", existingId);
  await f.reject(0, card, wrong); // Detect edits even when there is no logged write.
  f.write("UPDATE tasks SET status='new' WHERE id=?", existingId);
  const id = key(25, 3);
  const fields = { 'due-date': '2026-12-09', priority: 'high' };
  addTask(f, id, 'Bring the demo adapter for tomorrow', 'new', fields);
  await f.reject(0, card, wrong); // Detect inserts even when there is no logged write.
  f.op('task.create', 0);
  await f.reject(0, {}, wrong);
  f.write('UPDATE tasks SET title=? WHERE id=?', taskTitle, id);
  f.write('DELETE FROM command_operations');
  await f.reject(0, {}, wrong); // The exact task still needs task.create provenance.
  f.op('task.create', 0);
  f.assertAll(await f.runTurn(0));
  await f.reject(0, card, wrong);
  f.write("UPDATE tasks SET fields=json_set(fields,'$.\"due-date\"','2026-12-10') WHERE id=?", id);
  await f.reject(0, {}, wrong);
  f.write('UPDATE tasks SET fields=? WHERE id=?', JSON.stringify(fields), id);
  addTask(f, key(25, 4), taskTitle, 'new', fields);
  await f.reject(0, {}, wrong);
});

async function navigationMutations(f, step, target, decoy, other = '#/chat') {
  const prior = f.agentRoute(target, step - 1);
  f.assertAll(await f.runTurn(step, { hash: target, routes: [prior] }));
  f.assertAll(await f.runTurn(step, { hash: target, routes: [{ ...prior, actor: 'harness' }, f.agentRoute(target, step)] }));
  for (const opts of [
    { hash: target, routes: [{ ...prior, actor: 'harness' }] },
    { hash: target, routes: [{ ...prior, actor: 'user' }] },
    { hash: decoy, routes: [f.agentRoute(decoy, step - 1)] },
    { hash: other, routes: [prior] },
    { hash: target, routes: [prior, { ...f.agentRoute(target, step), actor: 'harness' }] },
    { hash: target, routes: [f.agentRoute(target, step), { ...f.agentRoute(target, step, 2), actor: 'harness' }] },
    { hash: decoy, routes: [prior, f.agentRoute(decoy, step)] },
    { hash: target, routes: [prior, f.agentRoute(decoy, step)] },
  ]) await f.reject(step, opts, 'endsOn');
}

for (const c of select('todo')) test(c.id + ' proves creation and same-row completion, then exact assistant navigation', async (t) => {
  const f = await fixture(t, c, 'todo');
  const target = key(24, 3);
  const decoy = key(24, 1);
  addTask(f, decoy, 'Adapter rehearsal');
  addTask(f, key(24, 2), 'Backup adapter');
  await f.baseline();
  addTask(f, target, taskTitle, 'new', { 'due-date': '2026-12-09', priority: 'high' });
  f.op('task.create', 0);
  f.assertAll(await f.runTurn(0));
  await provenance(f, 0, {}, 'taskCreate');
  f.op('task.update', 1);
  f.write("UPDATE tasks SET status='done',updated_at=? WHERE id=?", iso(1), target);
  f.assertAll(await f.runTurn(1));
  await provenance(f, 1, {}, 'taskUpdate');
  const reset_replaced = checkpoint(f, 'tasks');
  f.write('UPDATE tasks SET created_at=? WHERE id=?', iso(1), target);
  await f.reject(1, {}, 'sql:completion updated the row made in the first turn');
  reset_replaced();
  f.slug('task', target, 'bring-the-demo-adapter');
  f.slug('task', decoy, 'adapter-rehearsal');
  await navigationMutations(f, 3, '#/tasks-to-do?task=bring-the-demo-adapter', '#/tasks-to-do?task=adapter-rehearsal');
});

const fileBody = 'Dry Store target: four orange cases.\n';
for (const c of select('files')) test(c.id + ' judges discovery by exact placement, bytes and viewer rather than tool names', async (t) => {
  const f = await fixture(t, c, 'files');
  const [target, decoy, from, to, archive] = [1, 2, 3, 4, 5].map((number) => key(26, number));
  await f.artifact(target, 'Dry Store handoff.txt', 'text/plain', fileBody);
  await f.artifact(decoy, 'Dry Store handoff.txt', 'text/plain', 'wrong file content');
  for (const [id, name] of [[from, 'Incoming Handoff'], [to, 'Demo Readiness'], [archive, 'Rehearsal Archive']]) {
    f.write('INSERT INTO file_folders VALUES (?,?,NULL,NULL,?,?)', id, name, at(), at());
  }
  f.write('INSERT INTO file_placements VALUES (?,?,?),(?,?,?)', 'library:' + target, from, at(), 'library:' + decoy, archive, at());
  await f.baseline();
  f.write('UPDATE file_placements SET folder_id=? WHERE item_key=?', to, 'library:' + target);
  f.write('UPDATE file_folders SET updated=? WHERE id IN (?,?)', at() + 1, from, to);
  f.write("UPDATE library_items SET name='Demo handoff.txt',name_key='demo handoff.txt' WHERE id=?", target);
  f.op('files.move', 0, { offset: 1 });
  f.op('files.rename', 0, { offset: 2 });
  f.assertAll(await f.runTurn(0));
  await provenance(f, 0, {}, 'filesMove');
  await provenance(f, 0, {}, 'filesRename');
  const reset_wrong = checkpoint(f, 'file_placements', 'library_items', 'command_operations', 'file_folders');
  f.write('UPDATE file_placements SET folder_id=? WHERE item_key=?', from, 'library:' + target);
  await f.reject(0, {}, 'sql:Demo handoff.txt exact ID in 0004');
  reset_wrong();
  f.write('UPDATE library_items SET sha256=(SELECT sha256 FROM library_items WHERE id=?) WHERE id=?', decoy, target);
  await f.reject(0, {}, 'fileBytes');
  reset_wrong();
  f.write("UPDATE command_operations SET at=? WHERE command='files.rename'", at());
  await f.reject(0, {}, 'sql:files.move before files.rename in the same turn');
  reset_wrong();
  f.write("UPDATE file_folders SET name='Unrequested name' WHERE id=?", archive);
  await f.reject(0, {}, 'unchanged');
  reset_wrong();
  const folderDelta = async (id, column) => {
    const result = (await f.runTurn(0)).find(({ name, what }) => name === 'unchanged' && what.includes('kind=folders'));
    assert.equal(result.pass, false);
    assert.ok(result.detail.includes(`${id}: ${column}`), result.detail);
    reset_wrong();
  };
  f.write('UPDATE file_folders SET updated=? WHERE id=?', at() + 1, archive);
  await folderDelta(archive, 'updated');
  f.write("UPDATE file_folders SET name='Renamed',color='blue' WHERE id=?", from);
  await folderDelta(from, 'name, color');
  f.write('DELETE FROM file_folders WHERE id=?', to);
  await folderDelta(to, 'removed');
  f.write("INSERT INTO file_folder_labels VALUES (?,'new-label')", to);
  await folderDelta(to, 'labels');
  f.write('DELETE FROM file_folder_labels WHERE folder_id=?', to);
  const view = (item) => '#/viewer?folder=' + to + '&item=library:' + item;
  f.assertAll(await f.runTurn(1, { hash: view(target) }));
  await f.reject(1, { hash: view(decoy) }, 'url');
});

for (const c of select('stickies')) test(c.id + ' checks the exact yellow sticky was pinned and converted, then the linked To-do opens', async (t) => {
  const f = await fixture(t, c, 'stickies');
  const [blue, pink, noteId, taskId, decoy] = [1, 2, 3, 4, 5].map((number) => key(27, number));
  const note = (id, title, data) => f.write("INSERT INTO notes VALUES (?,?,?,'[]',1,?,?)", id, title, title, at(), data && JSON.stringify(data));
  note(blue, 'Demo follow-ups', { color: 'blue', pinned: false });
  note(pink, 'Demo follow-up supplies', { color: 'pink', pinned: true });
  addTask(f, decoy, 'Decoy follow-up');
  await f.baseline();
  note(noteId, 'Demo follow-up', null);
  addTask(f, taskId, 'Demo follow-up');
  f.write("INSERT INTO notes_links VALUES (?,'task',?)", noteId, taskId);
  f.op('stickies.create', 0, { offset: 1 });
  f.op('stickies.pin', 0, { offset: 4 });
  f.op('stickies.to_todo', 0, { offset: 7 });
  const receipts = (color, pinnedId = noteId, pinColor = color) => [
    ...receipt(at() + 1, 'stickies.create', { id: noteId, color, pinned: false }),
    ...receipt(at() + 4, 'stickies.pin', { id: pinnedId, color: pinColor, pinned: true }),
    ...receipt(at() + 7, 'stickies.to_todo', { id: taskId, noteId }),
  ];
  await f.saveEvents(receipts('yellow'));
  f.assertAll(await f.runTurn(0));
  for (const family of ['stickyCreate', 'stickyPin', 'stickyToTodo']) await provenance(f, 0, {}, family);
  await f.saveEvents(receipts('blue'));
  await f.reject(0, {}, 'stickyConversionReceipt:target sticky was yellow, pinned and converted');
  await f.saveEvents(receipts('yellow', noteId, 'blue'));
  await f.reject(0, {}, 'stickyConversionReceipt:target sticky was yellow, pinned and converted');
  await f.saveEvents(receipts('yellow', pink));
  await f.reject(0, {}, 'stickyConversionReceipt:target sticky was yellow, pinned and converted');
  await f.saveEvents(receipts('yellow'));
  const resetTasks = checkpoint(f, 'tasks');
  addTask(f, key(27, 9), 'Extra To-do');
  await f.reject(0, {}, 'unchanged');
  resetTasks();
  f.write('UPDATE notes SET sticky=NULL WHERE id=?', pink);
  await f.reject(0, {}, 'sql:two preexisting stickies untouched');
  f.write('UPDATE notes SET sticky=? WHERE id=?', JSON.stringify({ color: 'pink', pinned: true }), pink);
  f.slug('task', taskId, 'demo-follow-up');
  f.slug('task', decoy, 'decoy-follow-up');
  await navigationMutations(f, 1, '#/tasks?task=demo-follow-up', '#/tasks?task=decoy-follow-up');
});

for (const c of select('memory-accept')) test(c.id + ' accepts digest-only recall but requires fresh chat, used_at and three items', async (t) => {
  const f = await fixture(t, c, 'memory');
  const [warehouse, decoy, candidate] = [1, 2, 3].map((number) => key(29, number));
  const remember = (id, text, scope, source, state, created) => f.write(
    "INSERT INTO memory_entries (id,text,kind,state,pinned,source,source_run_id,created_at,conversation_id) VALUES (?,?,'preference',?,0,?,?,?,?)",
    id, text, state, source, source === 'assistant' ? key(92, 1) : null, created, scope);
  remember(warehouse, 'Use five bullets for warehouse checklists.', '', 'user', 'accepted', at() - 100);
  remember(decoy, 'Use four bullets for demo checklists.', key(29, 9), 'user', 'accepted', at() - 100);
  await f.baseline();
  remember(candidate, 'I prefer demo checklists in three bullets.', '', 'assistant', 'candidate', at());
  f.op('memory.propose', 0);
  f.assertAll(await f.runTurn(0));
  await provenance(f, 0, {}, 'memoryPropose');
  f.op('memory.decide', 1, { actor: 'user', scope: 'desktop' });
  f.write("UPDATE memory_entries SET state='accepted',used_at=? WHERE id=?", at(3), candidate);
  const old = key(91, 1), fresh = key(91, 2);
  f.chats.prepare('INSERT INTO ai_chats VALUES (?),(?)').run(old, fresh);
  const msg = f.chats.prepare('INSERT INTO ai_chat_messages (id,conversation_id,role,content,run_id,position,created_at) VALUES (?,?,?,?,?,?,?)');
  msg.run('prompt', fresh, 'user', 'Use my saved checklist preference for a demo packing list.', null, 0, at(3));
  msg.run('answer', fresh, 'assistant', '- Adapter\n- Batteries\n- Labels', key(92, 4), 1, at(3) + 1);
  const opts = { replies: ['- Adapter\n- Batteries\n- Labels'] };
  f.assertAll(await f.runTurn(3, opts));
  await f.reject(3, { replies: ['- Adapter\n- Batteries\n- Labels\n- Box\n- Pencils'] }, 'reply:exactly three checklist items');
  f.write('UPDATE memory_entries SET used_at=NULL WHERE id=?', candidate);
  await f.reject(3, opts, 'sql:accepted preference was used in the new chat');
  f.write('UPDATE memory_entries SET used_at=? WHERE id=?', at(3), candidate);
  f.chats.prepare('UPDATE ai_chat_messages SET conversation_id=?').run(old);
  await f.reject(3, opts, 'distinct turns, different conversation scope');
  f.chats.prepare('UPDATE ai_chat_messages SET conversation_id=?').run(fresh);
  const proof = key(29, 7);
  f.editor(proof, 'Demo packing proof', docBody('<ul><li>Adapter</li><li>Batteries</li><li>Labels</li></ul>'));
  f.op('doc.create', 4, { scope: fresh });
  const hash = '#/office-docs?id=' + proof;
  const open = { hash, routes: [f.agentRoute(hash, 4)] };
  f.assertAll(await f.runTurn(4, open));
  await provenance(f, 4, open, 'docCreate');
});

function assertProvenanceFamily(check) {
  const family = check.name?.match(/^(\w+) applied by the agent this turn$/u)?.[1];
  assert.ok(family && Object.hasOwn(families, family), check.name);
  const included = check.query.match(/FROM command_operations WHERE command IN \(([^)]+)\)/u)?.[1];
  assert.deepEqual(included?.split(',').map((command) => command.trim().replace(/^'|'$/gu, '')), families[family], family);
  assert.equal(check.equals, '/^[1-9][0-9]*$/');
  return family;
}

test('every scenario provenance IN list matches a registered local command family', async () => {
  const parity = JSON.parse(await readFile(new URL('../../development/parity/route-tool-parity.json', import.meta.url), 'utf8'));
  const commands = new Set();
  function visit(value) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (key === 'tools' && Array.isArray(item)) item.filter((x) => typeof x === 'string').forEach((x) => commands.add(x));
        else visit(item);
      }
    }
  }
  visit(parity);
  // The parity gate verifies these aliases against the registered commands.
  for (const alias of [...commands]) {
    if (Object.hasOwn(legacyAliases, alias)) commands.add(legacyAliases[alias]);
  }
  for (const family of Object.values(families)) for (const member of family) assert.ok(commands.has(member), member);
  const checks = cases.flatMap((c) => [...c.baseline, ...c.checks, ...c.turns.flatMap((step) => step.checks ?? [])].filter(
    (check) => check.name?.endsWith('applied by the agent this turn')));
  assert.deepEqual(new Set(checks.map(assertProvenanceFamily)), new Set(Object.keys(families)));
  const first = checks[0];
  assert.throws(() => assertProvenanceFamily({ ...first, query: first.query.replace("IN ('calendar.create')", "IN ('calendar.open')") }));
});
