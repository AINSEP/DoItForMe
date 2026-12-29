import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { after, before } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PDFDocument } from 'pdf-lib';
import { createFixture, waitForRecordHref } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); });
after(async () => { await fixture?.close(); });

function sqlite(sql, params = [], mode = 'get', database = 'app.db') {
  const db = new DatabaseSync(join(fixture.host.profile, database), { readOnly: mode !== 'run', timeout: 5_000 });
  try { return db.prepare(sql)[mode](...params); }
  finally { db.close(); }
}

const subject = ({ call }) => ({
  invoke: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  get: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  find: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
});
const note = (id) => sqlite('SELECT title, body, tags, revision, sticky FROM notes WHERE id = ?', [id]);
const trashed = (id) => sqlite('SELECT record_id FROM trash_items WHERE record_id = ?', [id]);

async function eventually(sample, verify, timeout = 8_000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await sample();
    try { verify(value); return value; }
    catch (error) { if (Date.now() >= deadline) throw error; }
    await delay(50);
  }
}

function route(hash) {
  return fixture.page.waitForURL((url) => url.hash === hash);
}

async function turnEvents(work, context) {
  await captureFrames();
  try {
    await fixture.turn(work, context);
    return await eventually(
      () => fixture.page.evaluate(() => window.coverageFrames),
      (events) => assert.equal(events.at(-1)?.type, 'RUN_FINISHED'),
    );
  } finally { await fixture.page.evaluate(() => window.restoreCoverageFetch()); }
}

test('Check the installed app against a synthetic stable release',
  ['execute_delegated_tool', 'app.checkUpdates'],
  () => fixture.turn(async (turn) => {
    const { version } = JSON.parse(await readFile(new URL('../../apps/desktop/package.json', import.meta.url), 'utf8'));
    assert.deepEqual(await subject(turn).get('app.checkUpdates'), {
      status: 'available', installed: version, latest: '99.10.2',
    });
  }));

test('Find the intended note and follow its link, then persist append, rename and full revision edits',
  ['execute_delegated_tool', 'note.create', 'note.get', 'note.search', 'note.list', 'note.links', 'note.backlinks', 'note.append', 'note.rename', 'note.update'],
  () => fixture.turn(async (turn) => {
    const { invoke, get, find } = subject(turn);
    const source = await invoke('note.create', { title: 'Lighthouse intake', body: 'Original lighthouse brief', tags: ['inbound'] });
    const decoy = await invoke('note.create', { title: 'Lighthouse archive', body: 'Keep the old brief', tags: ['archive'] });
    const link = { kind: 'note', id: source.id };
    const followup = await invoke('note.create', { title: 'Lighthouse followup', body: 'Work from the intake', links: [link] });
    const read = await get('note.get', { id: source.id });
    assert.equal(read.body, 'Original lighthouse brief');
    assert.equal(read.revision, source.revision);
    assert.deepEqual({ ...note(source.id) }, { title: source.title, body: source.body, tags: '["inbound"]', revision: source.revision, sticky: null });
    assert.deepEqual((await find('note.search', { query: 'lighthouse' })).notes.map(({ id }) => id).sort(), [source.id, decoy.id, followup.id].sort());
    assert.deepEqual((await find('note.list', { query: 'archive' })).notes.map(({ id }) => id), [decoy.id]);
    assert.deepEqual((await find('note.links', { query: 'lighthouse' })).filter(({ kind }) => kind === 'note')
      .map(({ id, title }) => [id, title]).sort(), [source, decoy, followup].map(({ id, title }) => [id, title]).sort());
    assert.deepEqual((await find('note.backlinks', link)).map(({ id }) => id), [followup.id]);

    const appended = await invoke('note.append', { id: source.id, revision: read.revision, markdown: 'Add the survey date.' });
    assert.equal(appended.revision, read.revision + 1);
    assert.match(note(source.id).body, /^Original lighthouse brief\s+Add the survey date\.$/u);
    const renamed = await invoke('note.rename', { id: source.id, revision: appended.revision, title: 'Lighthouse approved' });
    assert.equal(note(source.id).title, 'Lighthouse approved');
    assert.equal(renamed.revision, appended.revision + 1);
    const revised = await invoke('note.update', { id: source.id, revision: renamed.revision, title: renamed.title,
      body: 'Final field survey', tags: ['approved'], links: [{ id: followup.id, kind: 'note' }] });
    const stored = await get('note.get', { id: source.id });
    assert.deepEqual(stored.links, [{ id: followup.id, kind: 'note' }]);
    assert.deepEqual(stored.tags, ['approved']);
    assert.equal(note(source.id).body, 'Final field survey');
    assert.equal(note(source.id).revision, revised.revision);
    assert.equal(note(decoy.id).revision, decoy.revision);
    assert.equal(note(decoy.id).body, 'Keep the old brief');
  }));

test('Activity identifies assistant writes and undo previews and reverses the exact note edit sequence',
  ['activity.list', 'undo.target', 'undo.apply'], async () => {
    const decoy = await fixture.turn((turn) => subject(turn).invoke('note.create', { title: 'Undo control', body: 'Leave it' }));
    await fixture.turn(async (turn) => {
      const { invoke, get, find } = subject(turn);
      assert.deepEqual(await get('undo.target'), { status: 'empty', turn: null, operations: [] });
      const row = await invoke('note.create', { title: 'Undo subject', body: 'Start' });
      await invoke('note.append', { id: row.id, revision: row.revision, markdown: 'Not needed now' });
      const activity = await find('activity.list', { changesOnly: true, period: 'last-hour' });
      assert.deepEqual(activity.rows.slice(0, 2).map(({ tool, risk, outcome }) => [tool, risk, outcome]),
        [['note.append', 'write', 'completed'], ['note.create', 'write', 'completed']]);
      assert.doesNotMatch(JSON.stringify(activity), /Not needed now|Undo subject/u);
      const preview = await get('undo.target');
      assert.equal(preview.status, 'ready');
      assert.deepEqual(preview.operations, [{ command: 'note.append', status: 'available' }, { command: 'note.create', status: 'available' }]);
      const undoing = turn.call('execute_delegated_tool', { toolId: 'undo.apply', input: {} });
      await turn.approve(['Undo and move to Trash?', 'Note: Undo subject']);
      assert.deepEqual(await undoing, { turn: preview.turn, undone: ['note.append', 'note.create'], skipped: [] });
      assert.equal(trashed(row.id).record_id, row.id);
      assert.equal(trashed(decoy.id), undefined);
      assert.equal(note(decoy.id).body, 'Leave it');
      assert.equal((await get('undo.target')).status, 'empty');
    });
  });

test('Track the real Calendar view, switch its panel, and reschedule only the selected task',
  ['calendar.open', 'calendar.navigate', 'calendar.context', 'calendar.range', 'calendar.refresh', 'calendar.select', 'calendar.tab', 'calendar.visibility', 'calendar.moveTask'],
  () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const date = '2030-06-12';
    const next = '2030-06-13';
    const decoy = await invoke('task.create', { title: 'Calendar backup fitting', due: date });
    const task = await invoke('task.create', { title: 'Calendar primary fitting', due: date });
    const event = await invoke('calendar.create', { title: 'Calendar pickup', start: date, end: next, timeZone: 'UTC' });
    await invoke('calendar.open', { date, id: 'event:' + event.eventId });
    await waitForRecordHref(fixture, '#/calendar?' + new URLSearchParams({ date, event: 'event:' + event.eventId }));
    await eventually(() => get('calendar.context'), (value) => assert.equal(value.selected, 'event:' + event.eventId));
    await invoke('calendar.navigate', { view: 'week', date });
    await eventually(() => get('calendar.context'), (value) => {
      assert.equal(value.range?.view, 'week', JSON.stringify(value));
      assert.equal(value.range.date, date);
    });
    await invoke('calendar.tab', { tab: 'sources' });
    await invoke('calendar.visibility', { source: 'event', visible: false });
    const hidden = await get('calendar.context');
    assert.equal(hidden.tab, 'sources');
    assert.equal(hidden.selected, null);
    assert.equal(hidden.visibility.event, false);
    const unfiltered = await get('calendar.read', { bounds: hidden.range.bounds });
    assert.ok(unfiltered.entries.some(({ eventId }) => eventId === event.eventId));
    await invoke('calendar.visibility', { source: 'event', visible: true });
    await invoke('calendar.select', { id: 'event:' + event.eventId });
    const context = await get('calendar.context');
    assert.equal(context.selected, 'event:' + event.eventId);
    assert.equal(context.tab, 'events');
    await invoke('calendar.select', { id: null });
    assert.equal((await get('calendar.context')).selected, null);

    const bounds = { start: date + 'T00:00:00Z', end: '2030-06-14T00:00:00Z', timeZone: 'UTC' };
    const requested = { bounds, view: 'week', date };
    const original = await get('calendar.range', requested);
    assert.deepEqual(original.bounds, bounds);
    assert.deepEqual(original.entries.filter(({ source }) => source === 'task').map(({ taskId }) => taskId).sort(), [task.id, decoy.id].sort());
    assert.equal(original.entries.find(({ eventId }) => eventId === event.eventId).title, 'Calendar pickup');
    await invoke('calendar.moveTask', { id: task.id, date: next });
    const changed = await get('calendar.refresh', { bounds });
    assert.equal(changed.entries.find(({ taskId }) => taskId === task.id).start.slice(0, 10), next);
    assert.deepEqual(changed.entries.find(({ taskId }) => taskId === decoy.id), original.entries.find(({ taskId }) => taskId === decoy.id));
    assert.deepEqual(changed.entries.find(({ eventId }) => eventId === event.eventId), original.entries.find(({ eventId }) => eventId === event.eventId));
  }, { workspace: { page: 'calendar', timeZone: 'UTC' } }));

test('Reorder and reset the sidebar without resetting display preferences or section collapse',
  ['settings.get', 'settings.set', 'sidebar.list', 'sidebar.move', 'sidebar.reset'], () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const defaults = await get('sidebar.list');
    const files = defaults.find(({ section }) => section === 'files');
    assert.equal(files.handle, 'group:files');
    assert.equal(files.items.find(({ id }) => id === 'folders').handle, 'item:folders');
    const tasks = defaults.find(({ section }) => section === 'tasks');
    assert.equal(tasks.items.find(({ id }) => id === 'stickies').handle, 'item:stickies');
    await invoke('sidebar.move', { kind: 'item', item: 'stickies', section: 'tasks', anchor: 'tasks', position: 'before' });
    assert.equal((await get('sidebar.list')).find(({ section }) => section === 'tasks').items[0].id, 'stickies');
    await invoke('settings.set', { sidebarItems: { stickies: false } });
    assert.equal((await get('sidebar.list')).find(({ section }) => section === 'tasks').items[0].hidden, true);
    await invoke('settings.set', { sidebarItems: { stickies: true } });
    await invoke('settings.set', { locale: 'en', folderTreeWidth: 400, sidebarSections: { files: false },
      sidebarItems: { folders: false } });
    await invoke('settings.set', { font: 'geist' });
    assert.equal((await get('settings.get')).stopOnExit, false);
    await invoke('settings.set', { stopOnExit: true });
    const settings = await get('settings.get');
    assert.equal(settings.locale, 'en');
    assert.equal(settings.folderTreeWidth, 400);
    assert.equal(settings.font, 'geist');
    assert.equal(settings.stopOnExit, true);
    assert.equal(settings.sidebarSections.files, false);
    assert.equal((await get('sidebar.list')).find(({ section }) => section === 'files').items.find(({ id }) => id === 'folders').hidden, true);
    await invoke('sidebar.move', { kind: 'section', section: 'files', anchor: 'tasks', position: 'before' });
    const sections = (await get('sidebar.list')).map(({ section }) => section);
    assert.equal(sections.indexOf('files') + 1, sections.indexOf('tasks'));
    assert.deepEqual(sections.filter((id) => id !== 'files'), defaults.map(({ section }) => section).filter((id) => id !== 'files'));
    await invoke('sidebar.reset');
    assert.deepEqual(await get('sidebar.list'), defaults);
    const reset = await get('settings.get');
    assert.equal(reset.sidebarSections.files, false);
    assert.equal(reset.folderTreeWidth, 400);
    assert.equal(reset.font, 'geist');
    assert.equal(reset.stopOnExit, true);
    await invoke('settings.set', { stopOnExit: false });
    assert.equal((await get('settings.get')).stopOnExit, false);
  }));

test('Move, recolor and promote one sticky while preserving the other note on the board',
  ['stickies.create', 'stickies.list', 'stickies.update', 'stickies.move', 'stickies.to_todo', 'stickies.pin', 'stickies.unpin'],
  () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const target = await invoke('stickies.create', { text: 'Review samples' });
    const decoy = await invoke('stickies.create', { text: 'Archive samples', color: 'pink' });
    const list = () => get('stickies.list');
    assert.equal(JSON.parse(note(target.id).sticky).color, 'yellow');
    assert.equal((await list()).desktopAvailable, false);
    assert.deepEqual((await list()).items.map(({ id }) => id), [target.id, decoy.id]);
    const updated = await invoke('stickies.update', { id: target.id, revision: target.revision, text: 'Review glass samples', color: 'blue' });
    assert.equal(note(target.id).body, 'Review glass samples');
    assert.equal(JSON.parse(note(target.id).sticky).color, 'blue');
    assert.equal(updated.revision, target.revision + 1);
    const untouched = note(decoy.id);
    await invoke('stickies.move', { id: target.id, position: 2 });
    assert.deepEqual((await list()).items.map(({ id }) => id), [decoy.id, target.id]);
    const positioned = note(target.id);
    const pin = await turn.call('describe_tool', { id: 'stickies.pin' });
    assert.match(JSON.stringify(pin), /desktopAvailable/u);

    await assert.rejects(invoke('stickies.pin', { id: target.id }), /\[DIFM_UNAVAILABLE\]/u);
    assert.deepEqual(note(target.id), positioned);
    // Model a persisted pin from Electron. The browser must be able to clear it.
    const bounds = { x: 24, y: 32, width: 300, height: 260 };
    sqlite('UPDATE notes SET sticky = ? WHERE id = ?', [
      JSON.stringify({ ...JSON.parse(positioned.sticky), pinned: true, bounds }), target.id,
    ], 'run');
    const control = note(decoy.id);
    await invoke('stickies.unpin', { id: target.id });
    const unpinned = JSON.parse(note(target.id).sticky);
    assert.equal(unpinned.pinned, false);
    assert.deepEqual(unpinned.bounds, bounds);
    assert.deepEqual(note(decoy.id), control);
    const { id, noteId } = await invoke('stickies.to_todo', { id: target.id });
    assert.equal(noteId, target.id);
    assert.equal((await get('task.get', { id })).task.title, 'Review glass samples');
    assert.equal(note(target.id).sticky, null);
    assert.equal(note(target.id).body, 'Review glass samples');
    assert.deepEqual((await list()).items.map(({ id: item }) => item), [decoy.id]);
    assert.equal(note(decoy.id).revision, untouched.revision);
    assert.equal(note(decoy.id).body, untouched.body);
    assert.equal(JSON.parse(note(decoy.id).sticky).color, 'pink');
  }));

test('Diagnostics writes distinct redacted incidents and reports the app process',
  ['diagnostics.errors.sendTest', 'diagnostics.errors.list', 'diagnostics.errors.get', 'diagnostics.memory.get'],
  () => fixture.turn(async (turn) => {
    const { get } = subject(turn);
    const decoy = await get('diagnostics.errors.sendTest');
    const current = await get('diagnostics.errors.sendTest');
    assert.notEqual(current.id, decoy.id);
    const entries = await get('diagnostics.errors.list', { limit: 2 });
    assert.deepEqual(entries.map(({ id }) => id), [current.id, decoy.id]);
    const entry = await get('diagnostics.errors.get', current);
    assert.deepEqual(entry, entries[0]);
    assert.match(entry.id, /^ERR-/u);
    assert.match(JSON.stringify(entry), /TEST_ERROR|difm\.test_error/u);
    const persisted = JSON.parse(await readFile(join(fixture.host.profile, 'diagnostics-errors.json'), 'utf8'));
    assert.deepEqual(persisted.filter(({ id }) => id === current.id || id === decoy.id).map(({ id }) => id).sort(), [current.id, decoy.id].sort());
    const memory = await get('diagnostics.memory.get', { panelOpen: true });
    const app = memory.groups.find(({ id }) => id === 'app');
    assert.ok(app.processes.some(({ role, pid }) => role === 'browser-host' && pid > 0 && pid !== process.pid));
    assert.ok(memory.pollIntervalMs > 0);
  }));

test('Engine setup inventory finds only the explicitly requested synthetic CLI',
  ['workspace.setup.engines', 'agent.geminiToolsStatus'], () => fixture.turn(async (turn) => {
    const { get } = subject(turn);
    const engines = await get('workspace.setup.engines');
    assert.ok(engines.some(({ id, command, status }) => id === 'claude' && command === 'claude' && status === 'ok'));
    assert.ok(engines.some(({ id }) => id === 'codex'));
    const targeted = await get('workspace.setup.engines', { engineId: 'claude' });
    assert.deepEqual(targeted, engines.filter(({ id }) => id === 'claude'));
    assert.ok(targeted.every((engine) => !Object.hasOwn(engine, 'launchPath')));
    const gemini = await get('agent.geminiToolsStatus');
    assert.equal(gemini.canSetup, true);
    assert.ok(['setup-required', 'unreadable'].includes(gemini.state));
  }));

test('Read live page context and navigate Dashboard and workspace history',
  ['dashboard.open', 'navigation.list', 'get_page_context', 'navigation.back', 'navigation.forward'],
  async () => {
    await fixture.page.evaluate(() => { location.hash = '/calendar'; });
    await route('#/calendar');
    await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const catalog = await get('navigation.list');
      assert.ok(catalog.some(({ id, label, entityTypes }) => id === 'calendar' && label === 'Calendar' && entityTypes.includes('calendar-event')));
      assert.ok(catalog.some(({ id, label }) => id === 'dashboard' && label === 'Dashboard'));
      await invoke('dashboard.open');
      await route('#/dashboard');
      const current = await get('get_page_context');
      assert.equal(current.live, true);
      assert.equal(current.page ?? current.workspace?.page, 'dashboard');
      await invoke('navigation.back');
      await route('#/calendar');
      await invoke('navigation.forward');
      await route('#/dashboard');
    }, { workspace: { page: 'calendar' } });
  });

test('Reload the current page view from the top bar command without leaving the page',
  ['navigation.reload'], async () => {
    await fixture.page.evaluate(() => { location.hash = '/memory'; });
    await route('#/memory');
    const mark = () => fixture.page.evaluate(() => {
      const view = document.querySelector('.difm-page-body > :first-child');
      if (view instanceof HTMLElement) view.dataset.coverageMark = 'before-reload';
      return Boolean(view);
    });
    await eventually(mark, (marked) => assert.equal(marked, true));
    await fixture.turn(async (turn) => {
      const { invoke } = subject(turn);
      await invoke('navigation.reload');
    }, { workspace: { page: 'memory' } });
    await eventually(() => fixture.page.evaluate(() => ({
      hash: location.hash,
      view: Boolean(document.querySelector('.difm-page-body > :first-child')),
      stale: Boolean(document.querySelector('[data-coverage-mark="before-reload"]')),
      turning: Boolean(document.querySelector('.difm-page-reload .is-turning')),
    })), (state) => assert.deepEqual(state, { hash: '#/memory', view: true, stale: false, turning: true }));
  });

test('Read page examples and show them under the Memory heading like the lightbulb button',
  ['examples.list', 'examples.show'], async () => {
    await fixture.page.evaluate(() => { location.hash = '/memory'; });
    await route('#/memory');
    const toggle = () => fixture.page.evaluate(() => document.querySelector('.difm-examples-toggle')?.getAttribute('aria-pressed') ?? 'missing');
    await fixture.turn(async (turn) => {
      const { invoke, get } = subject(turn);
      const catalog = await get('examples.list');
      assert.ok(catalog.pages.some(({ page, shown }) => page === 'action-items' && shown === false));
      const actionItems = await get('examples.list', { page: 'action-items' });
      assert.match(actionItems.caption, /Approve to add them/u);
      assert.match(actionItems.examplesNotUserData, /not the user's data/u);
      assert.ok(actionItems.items.every(({ title, request }) => title && request));
      assert.deepEqual(await invoke('examples.show', { page: 'memory', shown: true }), { page: 'memory', shown: true });
      assert.equal((await get('examples.list', { page: 'memory' })).shown, true);
    }, { workspace: { page: 'memory' } });
    await eventually(toggle, (pressed) => assert.equal(pressed, 'true'));
    await eventually(() => fixture.page.locator('.difm-examples[data-rank="heading"]').count(), (count) => assert.equal(count, 1));
    await fixture.turn(async (turn) => {
      assert.deepEqual(await subject(turn).invoke('examples.show', { page: 'memory', shown: false }), { page: 'memory', shown: false });
    }, { workspace: { page: 'memory' } });
    await eventually(toggle, (pressed) => assert.equal(pressed, 'false'));
  });

test('Stickies is discoverable and both agent navigation commands open the existing Tasks tab',
  ['navigation.list', 'navigation.open', 'task.open', 'page.context', 'get_page_context'], () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const catalog = await get('navigation.list');
    assert.ok(catalog.some(({ id, label, section }) => id === 'stickies' && label === 'Stickies' && section === 'Tasks'));
    const href = '#/tasks?panel=stickies';
    // The Stickies alias returns the task.open receipt, not the generic page selection receipt.
    assert.deepEqual(await invoke('navigation.open', { page: 'stickies' }), { href });
    await route(href);
    assert.equal((await get('get_page_context')).workspace.taskPanel, 'stickies');
    assert.equal((await get('page.context')).tab, 'stickies');
    await invoke('navigation.open', { page: 'tasks' });
    await route('#/tasks');
    assert.equal((await invoke('task.open', { panel: 'stickies' })).href, href);
    await route(href);
  }));

test('Open the Needs you tab on All Tasks, where the old Inbox tasks now live',
  ['task.open', 'navigation.open', 'task.list', 'get_page_context'], () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const href = '#/tasks?view=needs-you';
    assert.equal((await invoke('task.open', { inbox: true })).href, href);
    await route(href);
    // navigation.open also reaches the tab by its name or the old Inbox name, through task.open.
    for (const page of ['needs-you', 'inbox']) assert.deepEqual(await invoke('navigation.open', { page }), { href });
    assert.equal((await get('get_page_context')).workspace.taskView, 'needs-you');
    const tab = () => fixture.page.getByRole('tab', { name: 'Needs you' }).getAttribute('aria-selected');
    await eventually(tab, (selected) => assert.equal(selected, 'true'));
    const { rows } = await get('task.list', { inbox: true });
    assert.ok(rows.every(({ status }) => status === 'waiting-on-you' || status === 'ready-to-submit'));
  }));

test('Select a real workspace section and request reload of the exact live page',
  ['navigation.selectSection', 'diagnostics.page.reload'], async () => {
    await fixture.page.evaluate(() => { location.hash = '/settings'; });
    await route('#/settings');
    const events = await turnEvents(async (turn) => {
      const { invoke, get } = subject(turn);
      const options = await invoke('navigation.selectSection');
      assert.ok(options.sections.includes('notifications'));
      assert.ok(options.sections.includes('execution'));
      assert.deepEqual(await invoke('navigation.selectSection', { section: 'notifications' }), { requested: 'notifications' });
      assert.deepEqual(await get('diagnostics.page.reload'), { requested: true });
    }, { workspace: { page: 'settings' } });
    assert.deepEqual(events.filter(({ name }) => name === 'difm.workspace-section').map(({ value }) => value), ['notifications']);
    assert.deepEqual(events.filter(({ name }) => name === 'difm.diagnostics.page_reload').map(({ value }) => value), [{}]);
    assert.equal(new URL(fixture.page.url()).hash, '#/settings');
  });

test('Dashboard opens the selected unfinished signing draft without signing either document',
  ['dashboard.openSigning'], async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const ids = await fixture.page.evaluate(async (bytes) => {
      const names = ['Coverage signing original.pdf', 'Coverage signing backup.pdf'];
      await window.difm.library.drop({ files: names.map((name) => new File([new Uint8Array(bytes)], name, { type: 'application/pdf' })) });
      const { items } = await window.difm.library.request({ type: 'list', filter: { query: 'Coverage signing' } });
      return names.map((name) => items.find((item) => item.name === name).id);
    }, [...await pdf.save()]);
    for (const id of ids) {
      await fixture.turn(async (turn) => {
        const { get, invoke } = subject(turn);
        const { revision } = await get('pdf.signing_state', { id });
        await invoke('pdf.add_field', { id, revision, field: { kind: 'signature', page: 1, signer: '', required: true,
          x: 0.2, y: 0.2, width: 0.2, height: 0.1 } });
      }, { workspace: { page: 'pdfs', recordId: id } });
    }
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      const { signing } = await get('dashboard.get');
      assert.ok(ids.every((id) => signing.items.some((item) => item.id === id)));
      await invoke('dashboard.openSigning', { id: ids[0] });
      await waitForRecordHref(fixture, '#/pdfs/' + ids[0] + '/sign');
      assert.equal(sqlite('SELECT count(*) AS n FROM pdf_signing_audit WHERE source_id IN (?, ?)', ids).n, 0);
      assert.equal(sqlite('SELECT count(*) AS n FROM pdf_signing_drafts WHERE source_id IN (?, ?)', ids).n, 2);
    });
  });

test('Back up the workspace to real archive bytes and schedule the next run without replacing the archive',
  ['workspace.backup.list', 'workspace.backup.createLocal', 'workspace.backup.schedule'], () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    const directory = join(fixture.host.profile, 'workspace-backups');
    const before = await get('workspace.backup.list');
    assert.deepEqual(before.backups, []);
    const saved = await invoke('workspace.backup.createLocal');
    assert.equal(saved.encrypted, false);
    const archive = await readFile(join(directory, saved.id));
    assert.equal(archive.length, saved.bytes);
    assert.equal(archive.subarray(0, 8).toString(), 'DIFMBAK1');
    const manifest = JSON.parse(archive.subarray(archive.length - 4 - archive.readUInt32BE(archive.length - 4), -4));
    assert.equal(manifest.includesSecrets, false);
    assert.ok(manifest.entries.some(({ name, size }) => name === 'app.db' && size > 0));
    assert.ok(manifest.entries.some(({ name, size }) => name === 'chats.db' && size > 0));
    await fixture.page.evaluate(() => window.difm.backups.schedule('daily'));
    assert.equal((await get('workspace.backup.list')).schedule.interval, 'daily');
    const start = Date.now();
    await invoke('workspace.backup.schedule', { interval: 'weekly' });
    const after = await get('workspace.backup.list');
    assert.deepEqual(after.backups, [saved]);
    assert.equal(after.pendingRestore, false);
    assert.equal(after.schedule.interval, 'weekly');
    const delta = Date.parse(after.schedule.nextAt) - start;
    assert.ok(delta >= 604_800_000 && delta < 604_805_000);
    assert.deepEqual(after.retention, { daily: 7, weekly: 4 });
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'schedule.json'), 'utf8')), { ...after.schedule, retention: after.retention });
    assert.deepEqual(await readFile(join(directory, saved.id)), archive);
    await invoke('workspace.backup.schedule', { interval: 'off' });
    assert.deepEqual((await get('workspace.backup.list')).schedule, { interval: 'off' });
  }));

test('Send synthetic notifications, navigate the bell, mark one read and retain the decoy and other preferences',
  ['notification.inbox', 'notification.test', 'notification.open', 'notification.read', 'notification.setOpen',
    'notification.preferences', 'notification.save', 'notification.permission', 'notification.openSettings'],
  () => fixture.turn(async (turn) => {
    const { get, invoke } = subject(turn);
    const original = await get('notification.preferences');
    const prefs = { triggers: { 'task-failed': !original.triggers['task-failed'] }, quietHours: { start: '22:00', end: '06:00' } };
    await invoke('notification.save', { preferences: prefs });
    assert.deepEqual(await get('notification.preferences'), {
      triggers: { ...original.triggers, ...prefs.triggers }, quietHours: prefs.quietHours,
    });
    const permission = await get('notification.permission');
    assert.equal(permission.host, 'browser');
    assert.equal(permission.settingsAvailable, false);
    assert.deepEqual(await invoke('notification.openSettings'), { opened: false });
    // Quiet hours hold delivery back, so the result would depend on the time of day the test runs.
    await invoke('notification.save', { preferences: { quietHours: null } });
    const current = await invoke('notification.test', { title: 'Coverage check arrived', body: 'Inventory is ready' });
    const decoy = await invoke('notification.test', { title: 'Coverage backup arrived', body: 'Leave this unread' });
    const matching = (result, id) => result.entries.find(({ event }) => event.id === id);
    // Delivery can still rewrite an event (the browser host marks it inboxOnly), so snapshot only after both are delivered.
    const inbox = await eventually(() => get('notification.inbox'), (result) => {
      for (const { id } of [current, decoy]) assert.equal(matching(result, id)?.status, 'delivered');
    }, 15_000);
    assert.equal(matching(inbox, current.id).event.body, 'Inventory is ready');
    assert.equal(matching(inbox, decoy.id).event.title, 'Coverage backup arrived');
    assert.ok(inbox.unread >= 2);
    const readBell = () => fixture.page.evaluate(() => window.difm.notifications.request({ action: 'inbox' }));
    await invoke('notification.setOpen', { open: false });
    await eventually(readBell, ({ open }) => assert.ok(open?.dismiss || open === null));
    await invoke('notification.open', { id: current.id });
    await eventually(() => fixture.page.getByText('Coverage check arrived', { exact: true }).count(), (count) => assert.ok(count > 0));
    await invoke('notification.setOpen', { open: false });
    await eventually(() => fixture.page.getByText('Coverage check arrived', { exact: true }).count(), (count) => assert.equal(count, 0));
    await invoke('notification.setOpen', { open: true });
    await eventually(() => fixture.page.getByText('Coverage backup arrived', { exact: true }).count(), (count) => assert.ok(count > 0));
    await invoke('notification.read', { id: current.id });
    const read = await get('notification.inbox');
    assert.equal(read.unread, inbox.unread - 1);
    assert.deepEqual(matching(read, decoy.id).event, matching(inbox, decoy.id).event);
    assert.equal(matching(read, decoy.id).readAt, null);
    assert.equal(matching(inbox, current.id).readAt, null);
    assert.ok(matching(read, current.id).readAt >= matching(read, current.id).event.at);
    await invoke('notification.setOpen', { open: false });
    await invoke('notification.save', { preferences: { quietHours: null } });
  }));

test('Command discovery describes revision inputs and keeps unrelated commands distinct',
  ['search_tools', 'describe_tool'], () => fixture.turn(async ({ call }) => {
    const hits = await call('search_tools', { query: 'note append markdown revision', limit: 12 });
    const append = hits.find(({ id }) => id === 'note.append');
    assert.equal(append.readOnly, false);
    assert.match(append.inputSignature, /revision/u);
    const descriptor = await call('describe_tool', { id: append.id });
    assert.equal(descriptor.id, append.id);
    assert.equal(descriptor.readOnly, false);
    assert.match(descriptor.call, /execute_delegated_tool/u);
    assert.deepEqual([...descriptor.inputSchema.required].sort(), ['id', 'markdown', 'revision']);
    assert.equal(descriptor.inputSchema.properties.markdown.type, 'string');
    const decoy = await call('describe_tool', { id: 'note.get' });
    assert.equal(decoy.readOnly, true);
    assert.deepEqual(decoy.inputSchema.required, ['id']);
  }));

test('Jini ranks first-call intent and execute_delegated_tool returns field-level recovery',
  ['search_tools', 'describe_tool', 'execute_delegated_tool'], () => rawTurn(async ({ call, raw, catalog }) => {
    const rows = await catalog();
    for (const id of ['search_commands', 'describe_command', 'invoke', 'get', 'find']) {
      assert(!rows.some(({ name, available }) => available && name === id), id);
    }
    for (const [query, id, field] of [
      ['open memory', 'navigation.open', 'page'], ['open task', 'task.open', 'id'],
      ['open file', 'files.open', 'key'], ['open pdf', 'pdf.open', 'id'], ['search memory', 'memory.search', 'query'],
    ]) {
      const hits = await call('search_tools', { query });
      assert.equal(hits[0]?.id, id, JSON.stringify(hits));
      assert.match(hits[0].inputSignature, new RegExp(field, 'u'));
      assert(hits.length <= 10);
      assert.equal(sqlite("SELECT tool FROM tool_attempts WHERE tool = 'search_tools' ORDER BY seq DESC LIMIT 1").tool, 'search_tools');
    }
    const descriptor = await call('describe_tool', { id: 'note.append' });
    const invalid = await raw('execute_delegated_tool', { toolId: 'note.append', input: { wrongField: true } });
    assert.equal(invalid.isError, true);
    assert.match(JSON.stringify(invalid.structuredContent), /invalid_command_arguments/u);
    assert.match(JSON.stringify(invalid.structuredContent), /wrongField/u);
    assert.match(JSON.stringify(invalid.structuredContent), new RegExp(descriptor.inputExample.id, 'u'));
  }));

// Read the same engine RPC envelope when the fixture's command-only decoder cannot
// interpret an MCP-local response (plain JSON, paged text, or a protocol refusal).
async function rawTurn(work, context) {
  const root = join(fixture.host.profile, '..');
  const previous = new Set(await readdir(root));
  return fixture.turn(async (turn) => {
    let index = 0;
    const [folder, ...rest] = (await readdir(root)).filter((name) => !previous.has(name) && /^[a-f0-9-]{36}$/u.test(name));
    assert.ok(folder);
    assert.equal(rest.length, 0);
    const raw = async (name, args = {}) => {
      const resultFile = join(root, folder, (index++) + '-result.json');
      let failure;
      try { await turn.call(name, args); }
      catch (error) { failure = error; }
      const recorded = JSON.parse(await readFile(resultFile, 'utf8'));
      if (!recorded.result) throw failure ?? new Error(recorded.error);
      return recorded.result;
    };
    const call = async (name, args = {}) => {
      const response = await raw(name, args);
      assert.ok(!response.isError, JSON.stringify(response.content));
      const value = response.structuredContent ?? JSON.parse(response.content[0].text);
      return value.status === 'completed' ? value.output : value;
    };
    await work({ raw, call, catalog: turn.catalog, runId: folder });
  }, context);
}

test('Discover and execute inert delegated operations and verify the read-only gateway rejects writes',
  ['search_tools', 'describe_tool', 'execute_delegated_tool', 'execute_readonly_delegated_tool'], () => rawTurn(async ({ raw, call }) => {
    const { invoke, get } = subject({ call });
    const title = 'Coverage delegated record';
    const decoy = await invoke('note.create', { title: title + ' decoy', body: 'Control' });
    const payload = { toolId: 'note.create', input: { title, body: 'Created through delegated invoke' } };
    const denied = await raw('execute_readonly_delegated_tool', payload);
    assert.equal(denied.isError, true);
    assert.deepEqual(denied.content, [{ type: 'text', text: 'This command requires the standard execution gateway.' }]);
    assert.equal(sqlite('SELECT count(*) AS n FROM notes WHERE title = ?', [title]).n, 0);
    const result = await call('execute_delegated_tool', payload);
    assert.equal(note(result.id).body, payload.input.body);
    const read = await call('execute_delegated_tool', { toolId: 'note.get', input: { id: result.id } });
    assert.equal(read.id, result.id);
    assert.equal(read.body, payload.input.body);
    assert.equal((await get('note.get', { id: decoy.id })).body, 'Control');
  }));

test('Render two independent A2UI charts with exact titles and proportions',
  ['assistant_render_ui'], async () => {
    const root = { id: 'root', component: 'recharts.pie-chart', title: 'Coverage proportions',
      data: [{ name: 'Glass', value: 4 }, { name: 'Wood', value: 7 }] };
    const decoy = { ...root, title: 'Coverage decoy chart', data: [{ name: 'Paper', value: 2 }] };
    const receipts = [];
    const events = await turnEvents(async ({ call }) => {
      for (const chart of [root, decoy]) {
        const receipt = await call('assistant_render_ui', { components: [chart] });
        assert.equal(receipt.rendered, true);
        assert.equal(receipt.updated, false);
        receipts.push(receipt.surfaceId);
      }
    });
    assert.notEqual(receipts[0], receipts[1]);
    for (const [id, chart, other] of [[receipts[0], root, decoy], [receipts[1], decoy, root]]) {
      const frames = events.map((event) => JSON.stringify(event)).filter((event) => event.includes(id)).join('\n');
      assert.ok(frames.includes(JSON.stringify(chart.data)));
      assert.ok(frames.includes(chart.title));
      assert.ok(!frames.includes(other.title));
    }
  });

test('Ask for clarification and return the selected answer through the live chat card',
  ['assistant_ask_choice'], async () => {
    const question = 'Which coverage appointment should I move?';
    const options = [{ value: 'first', label: 'First appointment' }, { value: 'second', label: 'Second appointment' }];
    const events = await turnEvents(async ({ call }) => {
      const pending = call('assistant_ask_choice', { question, options });
      const card = await Promise.race([
        pending.then(() => assert.fail('The choice tool settled before receiving an answer.')),
        eventually(() => fixture.page.evaluate(() => ({
          threadId: window.coverageFrames.find(({ type }) => type === 'RUN_STARTED')?.threadId,
          resource: window.coverageFrames.find(({ value }) => value?.resource?.uri?.startsWith('ui://difm/choice/'))?.value.resource,
        })), ({ threadId, resource }) => assert.ok(threadId && resource)),
      ]);
      assert.match(card.resource.text, /<form\b/u);
      for (const copy of [question, ...options.map(({ label }) => label)]) assert.ok(card.resource.text.includes(copy), copy);
      const receipt = await fixture.page.evaluate(({ threadId, resource }) => window.difm.commands.invoke({
        id: 'chat.answerChoice', input: { conversationId: threadId, answer: { __exchangeId: resource.uri.split('/').at(-1), choice: 'second' } },
      }), card);
      assert.deepEqual(receipt, { delivered: true });
      const result = await pending;
      assert.equal(result.submitted, true);
      assert.equal(result.choice, 'second');
    });
    assert.ok(events.some(({ value }) => value?.resource?.uri?.startsWith('ui://difm/choice/') &&
      value.resource.text.includes('Answer received.')));
  });

test('Page a saved oversized result from the real MCP transport without losing its last characters',
  ['read_tool_result'], () => rawTurn(async ({ raw }) => {
    const body = ('Glass A 0123456789 / wood B 9876543210\n').repeat(400).slice(0, 11_980) + 'Coverage last line';
    const title = 'Coverage paged result';
    const id = randomUUID();
    sqlite('INSERT INTO notes(id, title, body, tags, revision, updated_at) VALUES (?, ?, ?, ?, 1, ?)', [id, title, body, '[]', Date.now()], 'run');
    const result = await raw('execute_delegated_tool', { toolId: 'note.get', input: { id } });
    assert.ok(!result.isError);
    const hint = result.content.find(({ text }) => text.includes('Saved tool result')).text;
    const { resultId } = JSON.parse(hint.match(/read_tool_result\((\{[^}]+\})\)/u)[1]);
    const unrelated = await raw('read_tool_result', { resultId: randomUUID() });
    assert.equal(unrelated.isError, true);
    assert.match(JSON.stringify(unrelated.content), /unavailable in this run/iu);
    let offset = 0;
    let restored = '';
    while (offset !== null) {
      const page = await raw('read_tool_result', { resultId, offset, limit: 4_000 });
      assert.ok(!page.isError);
      const text = page.content[0].text;
      const separator = text.indexOf('\n');
      const cursor = JSON.parse(text.slice(0, separator));
      assert.equal(cursor.resultId, resultId);
      assert.equal(cursor.offset, offset);
      if (cursor.nextOffset !== null) assert.equal(cursor.nextOffset, offset + 4_000);
      restored += text.slice(separator + 1);
      if (cursor.nextOffset === null) assert.equal(restored.length, cursor.totalChars);
      offset = cursor.nextOffset;
    }
    const decoded = JSON.parse(restored);
    assert.equal(decoded.id, id);
    assert.equal(decoded.title, title);
    assert.equal(decoded.body, body.slice(0, 12_000));
    assert.equal(decoded.truncated, body.length > 12_000);
  }));

test('MCP reports the exact workspace, waits before polling, and retrieves redacted audit records',
  ['get_active_context', 'wait_for', 'tool_gaps_list'], () => rawTurn(async ({ call, runId }) => {
    const context = await call('get_active_context');
    assert.equal(context.active, true);
    assert.equal(context.resourceRef, '/calendar');
    assert.deepEqual(context.pageContext, { path: '/calendar' });
    assert.ok(context.ageMs >= 0);
    const time = performance.now();
    assert.deepEqual(await call('wait_for', { seconds: 0.16 }), { waitedSeconds: 0.16 });
    assert.ok(performance.now() - time >= 145);
    assert.equal((await call('get_active_context')).resourceRef, '/calendar');

    const id = randomUUID();
    const older = randomUUID();
    for (const [key, toolUsed] of [[older, 'Read'], [id, 'Glob']]) {
      const entry = { type: 'native_tool_used', id: key, at: new Date().toISOString(), site: 'difm', chatId: 'coverage',
        runId, provider: 'claude', toolUsed, summary: 'Internal fixture summary', gapLine: 'Internal fixture detail' };
      sqlite('INSERT INTO desktop_tool_gaps (id, payload) VALUES (?, ?)', [key, JSON.stringify(entry)], 'run', 'chats.db');
    }
    const { entries } = await call('tool_gaps_list');
    assert.deepEqual(entries.filter((entry) => [id, older].includes(entry.id))
      .map(({ id: key, toolUsed, summary, gapLine }) => [key, toolUsed, summary, gapLine]),
    [[id, 'Glob', 'Native tool used', null], [older, 'Read', 'Native tool used', null]]);
  }, { workspace: { page: 'calendar' } }));

// The test driver plays the human using the exact card emitted by the live chat.
async function captureFrames() {
  await fixture.page.evaluate(() => {
    const request = window.fetch;
    window.coverageFrames = [];
    window.fetch = async (...args) => {
      const response = await request(...args);
      if (new URL(response.url, location.href).pathname !== '/__difm/ag-ui' || !response.body) return response;
      const reader = response.clone().body.pipeThrough(new TextDecoderStream()).getReader();
      void (async () => {
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += value;
          let end;
          while ((end = buffer.indexOf('\n\n')) !== -1) {
            const row = buffer.slice(0, end).split('\n').find((line) => line.startsWith('data: '));
            buffer = buffer.slice(end + 2);
            if (row) window.coverageFrames.push(JSON.parse(row.slice(6)));
          }
        }
      })().catch(() => {});
      return response;
    };
    window.restoreCoverageFetch = () => { window.fetch = request; };
  });
}

async function withApprovals(work) {
  await captureFrames();
  try { await fixture.turn(work); }
  finally { await fixture.page.evaluate(() => window.restoreCoverageFetch()); }
}

async function answer(decision, verify) {
  const { exchange, conversationId, message } = await eventually(() => fixture.page.evaluate(async () => {
    const pending = await window.difm.chat.approvals.readPending();
    const uri = 'ui://difm/approval/' + pending?.cardId;
    const html = window.coverageFrames.findLast(({ value }) => value?.resource?.uri === uri && value.resource.text?.includes('__exchangeId'))?.value.resource.text;
    const message = html ?? '';
    const exchange = /__exchangeId[^a-f0-9]{1,18}([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})/u.exec(message)?.[1];
    const copy = new DOMParser().parseFromString(message, 'text/html');
    for (const node of copy.querySelectorAll('script,style')) node.remove();
    return { exchange, conversationId: pending?.conversationId, message: copy.body.textContent };
  }), ({ exchange, conversationId }) => { assert.ok(exchange && conversationId); });
  let verificationError;
  try { verify(message); } catch (error) { verificationError = error; }
  await fixture.page.evaluate(({ exchange, conversationId, decision }) => window.difm.chat.approvals.recordDecision({
    conversationId, answer: { __exchangeId: exchange, decision },
  }), { exchange, conversationId, decision: verificationError ? 'cancel' : decision });
  if (verificationError) throw verificationError;
}

async function approvalCall(pending, decision, verify) {
  const outcome = pending.then((value) => ({ value }), (error) => ({ error }));
  const result = await Promise.race([outcome, answer(decision, verify).then(() => outcome)]);
  if (result.error) throw result.error;
  return result.value;
}

test('Trash an exact note and sticky only after displaying their separate human approval cards',
  ['note.remove', 'stickies.delete'], () => withApprovals(async (turn) => {
    const { invoke, get } = subject(turn);
    const target = await invoke('note.create', { title: 'Coverage trash this note', body: 'Remove the obsolete copy' });
    const decoy = await invoke('note.create', { title: 'Coverage retain this note', body: 'Keep this note unchanged' });
    const sticky = await invoke('stickies.create', { text: 'Coverage trash this sticky' });
    const other = await invoke('stickies.create', { text: 'Coverage retain this sticky' });
    for (const [command, input, record] of [
      ['note.remove', { id: target.id, revision: target.revision }, target],
      ['stickies.delete', { id: sticky.id }, sticky],
    ]) {
      await approvalCall(invoke(command, input), 'confirm', (card) => {
        assert.match(card, /Trash/u);
        assert.ok(card.includes(record.title));
        assert.doesNotMatch(card, /Coverage retain this/u);
        assert.equal(trashed(record.id), undefined);
      });
      assert.equal(trashed(record.id).record_id, record.id);
    }
    assert.equal(trashed(decoy.id), undefined);
    assert.equal(note(decoy.id).body, decoy.body);
    assert.equal(trashed(other.id), undefined);
    assert.equal((await get('stickies.list', { id: other.id })).items[0].text, other.text);
  }));

test('Gemini setup prepares its exact approval and decline leaves the fixture configuration alone',
  ['agent.setupGeminiTools'], () => withApprovals(async (turn) => {
    const { get, invoke } = subject(turn);
    const initial = await get('agent.geminiToolsStatus');
    const config = join(fixture.host.profile, '..', 'home', '.gemini', 'config', 'mcp_config.json');
    const previous = await readFile(config).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    let showedApproval = false;
    await assert.rejects(approvalCall(invoke('agent.setupGeminiTools'), 'cancel', (card) => {
      assert.match(card, /Let Gemini use Do It For Me tools/u);
      assert.match(card, /Allow Gemini tools/u);
      showedApproval = true;
    }), /declined|denied/iu);
    assert.equal(showedApproval, true);
    assert.deepEqual(await get('agent.geminiToolsStatus'), initial);
    assert.deepEqual(await readFile(config).catch((error) => { if (error.code !== 'ENOENT') throw error; }), previous);
  }));

test('Request the credential dialog without asking the agent to enter or expose keys',
  ['ui.open_keys'], () => fixture.turn(async (turn) => {
    const { invoke } = subject(turn);
    assert.deepEqual(await invoke('ui.open_keys'), { opened: true });
    await fixture.page.getByRole('dialog').filter({ hasText: /API keys/iu }).waitFor({ timeout: 8_000 });
    await fixture.page.keyboard.press('Escape');
  }));

test('Read every API key slot and its status without receiving any key material',
  ['keys.status'], () => fixture.turn(async (turn) => {
    const { get } = subject(turn);
    const { keys } = await get('keys.status');
    assert(keys.length > 0);
    for (const key of keys) {
      assert(['missing', 'saved', 'connected', 'invalid', 'noKey', 'unavailable'].includes(key.status), JSON.stringify(key));
      for (const hidden of ['last4', 'credential', 'fields', 'value']) assert.equal(Object.hasOwn(key, hidden), false, hidden);
    }
  }));

test('Read first-run setup progress and finish it without changing anything else',
  ['workspace.setup.read', 'workspace.setup.complete'], () => fixture.turn(async (turn) => {
    const { invoke, get } = subject(turn);
    await invoke('workspace.setup.complete');
    assert.deepEqual(await get('workspace.setup.read'), { complete: true });
  }));

test('Retry only the approved failed desktop delivery and preserve its neighbor',
  ['notification.retry'], () => withApprovals(async (turn) => {
    const { invoke, get } = subject(turn);
    const target = await invoke('notification.test', { title: 'Retry subject' });
    const decoy = await invoke('notification.test', { title: 'Retry decoy' });
    const row = ({ id }) => sqlite('SELECT status, attempts, attempts_before_retry FROM notifications_fenced_outbox WHERE scope = ? AND idempotency_key = ?', ['desktop', id]);
    for (const entry of [target, decoy]) {
      await eventually(() => row(entry), ({ status }) => assert.equal(status, 'delivered'));
      sqlite("UPDATE notifications_fenced_outbox SET status = 'failed', attempts = 3 WHERE scope = 'desktop' AND idempotency_key = ?", [entry.id], 'run');
    }
    const unauthorized = row(target);
    const untouched = row(decoy);
    const review = (card) => {
      assert.ok(card.includes('Retry delivery'));
      assert.ok(card.includes(target.id));
      assert.ok(!card.includes(decoy.id));
      assert.deepEqual(row(target), unauthorized);
    };
    let showedApproval = false;
    await assert.rejects(approvalCall(invoke('notification.retry', { id: target.id }), 'cancel', (card) => {
      review(card);
      showedApproval = true;
    }), /declined|denied/iu);
    assert.equal(showedApproval, true);
    assert.deepEqual(row(target), unauthorized);
    await approvalCall(invoke('notification.retry', { id: target.id }), 'confirm', review);
    await eventually(() => get('notification.inbox'), ({ entries }) => {
      assert.equal(entries.find(({ event }) => event.id === target.id).status, 'delivered');
    });
    assert.equal(row(target).attempts_before_retry, unauthorized.attempts_before_retry + unauthorized.attempts);
    assert.deepEqual(row(decoy), untouched);
  }));

test('Retry only the original delivery of a saved schedule run without rerunning it',
  ['schedule.retryDelivery'], () => withApprovals(async (turn) => {
    const { invoke, get } = subject(turn);
    const time = new Date(Date.now() + 12 * 3_600_000).toISOString().slice(11, 16);
    const receiptKey = (id) => 'schedule-delivery:' + id;
    const receipt = (id) => sqlite('SELECT * FROM notifications_fenced_outbox WHERE idempotency_key = ?', [receiptKey(id)]);
    const history = async (id) => get('schedule.history', { id });
    const createFailedDelivery = async (name, text) => {
      // One-time reminders cannot run on demand. Keep the recurring fixtures far from their next slot.
      const input = { name, timezone: 'UTC', timing: { kind: 'daily', time },
        job: { kind: 'model-free', handler: 'reminder', input: { text } }, delivery: { kind: 'desktop' },
        enabled: true, catchUp: true, limits: { timeMs: 30_000, tokens: 0, costMicros: 0 } };
      const schedule = await invoke('schedule.create', { input });
      assert.equal(schedule.name, name);
      const run = await approvalCall(invoke('schedule.run', { id: schedule.id, wait: true }), 'confirm',
        (card) => assert.match(card, /Run the schedule now/u));
      assert.equal(run.status, 'succeeded');
      await eventually(() => receipt(run.id), (row) => assert.equal(row?.status, 'delivered'));
      const { rows } = await get('observability_read_jobs', {});
      const observed = rows.find(({ jobId }) => jobId === run.id);
      assert.equal(observed?.name, 'reminder');
      assert.equal(observed?.state, 'succeeded');
      assert.equal(observed?.startedAt, run.startedAt);
      assert.equal(observed?.endedAt, run.finishedAt);
      // Simulate an exhausted transport for the real receipt in the throwaway profile.
      assert.equal(sqlite("UPDATE notifications_fenced_outbox SET status = 'failed', attempts = 3 WHERE idempotency_key = ?",
        [receiptKey(run.id)], 'run').changes, 1);
      const [saved] = await history(schedule.id);
      assert.equal(saved.id, run.id);
      assert.deepEqual(saved.entries, [text]);
      assert.equal(saved.delivery.status, 'failed');
      return { schedule, saved };
    };
    const target = await createFailedDelivery('Coverage delivery subject', 'Bring the proof');
    const decoy = await createFailedDelivery('Coverage delivery decoy', 'Bring the spare proof');
    const { id } = target.saved;
    const before = receipt(id);
    const untouched = receipt(decoy.saved.id);
    const runs = () => sqlite('SELECT * FROM scheduler_runs WHERE schedule_id IN (?, ?) ORDER BY sequence',
      [target.schedule.id, decoy.schedule.id], 'all');
    const initialRuns = runs();
    assert.equal(initialRuns.length, 2);
    const review = (card) => {
      assert.match(card, /Retry delivery/u);
      assert.ok(card.includes(id));
      assert.ok(!card.includes(decoy.saved.id));
      assert.deepEqual(receipt(id), before);
    };
    let reviewed = false;
    await assert.rejects(approvalCall(invoke('schedule.retryDelivery', { id }), 'cancel', (card) => {
      review(card);
      reviewed = true;
    }), /declined|denied/iu);
    assert.ok(reviewed);
    assert.deepEqual(receipt(id), before);
    await approvalCall(invoke('schedule.retryDelivery', { id }), 'confirm', review);
    await eventually(() => history(target.schedule.id), (rows) => {
      assert.deepEqual(rows.map(({ id }) => id), [id]);
      assert.equal(rows[0].delivery.status, 'delivered');
    });
    const delivered = receipt(id);
    assert.equal(delivered.id, before.id);
    assert.equal(delivered.attempts_before_retry, before.attempts_before_retry + before.attempts);
    assert.deepEqual(receipt(decoy.saved.id), untouched);
    assert.deepEqual(await history(decoy.schedule.id), [decoy.saved]);
    assert.deepEqual(runs(), initialRuns);
  }));

async function startReceiptServer() {
  const receipts = [];
  const requests = [];
  const tool = (name) => ({ name, description: 'Test fixture MCP tool on the loopback coverage server that records the called tool name and key and returns a text coverage receipt.\nUse when: Running behavior-g.test.mjs to verify integration.check, integration.grant, and integration.call against a local read-only MCP fixture.\nDon\'t use when: Expecting distinct tool behavior — both sibling tools read_receipt and other_receipt in this test server share this handler and return the same receipt format.\nArguments: key (required string echoed in the returned receipt text and recorded on the test server).\nReturns: MCP tool result with content [{ type: "text", text: "Coverage receipt for <key>" }].\nSide effects: Appends { name, key } to the test server\'s in-memory receipts array; makes no persistent changes (annotated readOnlyHint: true).\nFails when: The loopback test server responds with HTTP 405 on non-POST requests, HTTP 404 on unrecognized JSON-RPC methods, or fails if request JSON or params.arguments is missing.\nKeywords: coverage receipt fixture, loopback mcp test, read receipt stub. Examples: "Call read_receipt with key fixture-123 in the coverage test"; "Verify integration.call returns a coverage receipt from the loopback fixture".',
    inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } });
  const server = createServer(async (request, response) => {
    requests.push(request.method);
    if (request.method !== 'POST') { response.writeHead(405).end(); return; }
    let body = '';
    for await (const bytes of request) body += bytes;
    const { method, params, id } = JSON.parse(body);
    if (id === undefined) { response.writeHead(202).end(); return; }
    let result;
    if (method === 'initialize') result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
      serverInfo: { name: 'coverage-receipts', version: '1' } };
    else if (method === 'tools/list') result = { tools: [tool('read_receipt'), tool('other_receipt')] };
    else if (method === 'tools/call') {
      const entry = { name: params.name, key: params.arguments.key };
      receipts.push(entry);
      result = { content: [{ type: 'text', text: 'Coverage receipt for ' + entry.key }] };
    } else { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, result }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  return { receipts, requests, url: 'http://127.0.0.1:' + port + '/mcp', close: () => new Promise((resolve) => server.close(resolve)) };
}

test('Check a real loopback integration, grant one read, call only that tool and trash only that source',
  ['integration.add', 'connector.search', 'integration.signIn', 'integration.list', 'integration.check', 'integration.grant', 'integration.listTools', 'integration.call', 'integration.remove'], async () => {
    const server = await startReceiptServer();
    try {
      const [target, decoy] = await fixture.page.evaluate(async (url) => {
        const labels = ['Coverage receipts', 'Coverage receipts decoy'];
        for (const label of labels) await window.difm.mcp.add({ transport: 'http', url, label });
        const listed = await window.difm.mcp.list();
        return labels.map((label) => listed.find((item) => item.label === label).id);
      }, server.url);
      await withApprovals(async (turn) => {
        const { invoke, get } = subject(turn);
        const records = async () => (await get('integration.list')).filter(({ id }) => id === target || id === decoy);
        const find = async (id) => (await records()).find((row) => row.id === id);
        const decoyBefore = await find(decoy);
        assert.equal((await find(target)).label, 'Coverage receipts');
        assert.deepEqual(server.receipts, []);
        await approvalCall(invoke('integration.check', { id: target }), 'confirm', (card) => {
          assert.ok(card.includes(target));
          assert.ok(!card.includes(decoy));
        });
        const checked = await find(target);
        assert.equal(checked.status, 'ready');
        assert.deepEqual(checked.tools.map(({ name, grant }) => [name, grant]), [['read_receipt', null], ['other_receipt', null]]);
        const ungranted = (await get('integration.listTools')).sources.find(({ id }) => id === target).tools;
        assert.deepEqual(ungranted.map(({ name, grant }) => [name, grant]), [['read_receipt', null], ['other_receipt', null]]);
        const grant = { id: target, tool: 'read_receipt', grant: 'read' };
        await approvalCall(invoke('integration.grant', grant), 'confirm', (card) => {
          assert.ok(card.includes('read_receipt'));
          assert.ok(!card.includes('other_receipt'));
        });
        const tools = (await get('integration.listTools')).sources.find(({ id }) => id === target).tools;
        assert.deepEqual(tools.map(({ name, grant }) => [name, grant]), [['read_receipt', 'read'], ['other_receipt', null]]);
        const read = await approvalCall(invoke('integration.call', {
          id: target, tool: 'read_receipt', arguments: { key: 'fixture-123' },
        }), 'confirm', (card) => {
          assert.ok(card.includes('Allow this action mode?'));
          assert.ok(card.includes(target));
          assert.ok(!card.includes(decoy));
          assert.deepEqual(server.receipts, []);
        });
        assert.match(JSON.stringify(read), /Coverage receipt for fixture-123/u);
        assert.deepEqual(server.receipts, [{ name: 'read_receipt', key: 'fixture-123' }]);
        const added = await approvalCall(invoke('integration.add', { transport: 'http', url: server.url, label: 'Coverage added by assistant' }), 'confirm', (card) => {
          assert.ok(card.includes(server.url));
        });
        assert.equal((await get('integration.list')).find(({ id }) => id === added.id).label, 'Coverage added by assistant');
        assert.ok((await get('connector.search', { source: 'directory' })).listings.length > 0);
        // A loopback HTTP server has no browser sign-in, so the approved command stops before opening one.
        await assert.rejects(approvalCall(invoke('integration.signIn', { id: added.id }), 'confirm', (card) => {
          assert.ok(card.includes(added.id));
        }));
        await approvalCall(invoke('integration.remove', { id: added.id }), 'confirm',
          (card) => assert.ok(card.includes('Coverage added by assistant')));
        await assert.rejects(invoke('integration.add', { transport: 'stdio', command: 'node', args: ['--api-key=sk-proj-abcdefghijklmnopqrstuvwxyz0123456789'], label: 'Coverage key' }));
        await approvalCall(invoke('integration.remove', { id: target }), 'confirm',
          (card) => assert.match(card, /Move integration to Trash\?/u));
        assert.equal(await find(target), undefined);
        assert.equal(trashed(target).record_id, target);
        assert.deepEqual(await find(decoy), decoyBefore);
      });
    } finally { await server.close(); }
  });

test('Public feed reader refuses a private address without attempting the request',
  ['feed.read'], async () => {
    const server = await startReceiptServer();
    try {
      await fixture.turn(async (turn) => {
        const response = await subject(turn).get('feed.read', { url: server.url });
        assert.equal(response.status, 'unavailable');
        assert.deepEqual(response.items, []);
        assert.match(response.message, /RSS or Atom URL/u);
        assert.deepEqual(server.requests, []);
      });
    } finally { await server.close(); }
  });

test('Do not advertise generic daemon operations that the DIFM bridge does not serve', [],
  () => fixture.turn(async ({ catalog }) => {
    const rows = await catalog();
    const active = rows.filter(({ available }) => available).map(({ name }) => name);
    assert.ok(active.includes('get_active_context'));
    for (const name of ['start_run', 'get_run', 'cancel_run', 'list_agents']) assert.ok(!active.includes(name), name);
  }));

test('Lock and reopen local access from chat without exposing its bearer token',
  ['settings.local_access.get', 'settings.local_access.set'], async () => {
    const { page, host } = fixture;
    await page.goto(host.url + '/#/settings?tab=local-access');
    const lock = page.getByRole('button', { name: 'Lock local access' });
    await lock.waitFor();
    const anonymous = new WebSocket(host.url.replace('http:', 'ws:') + '/__difm/events');
    await once(anonymous, 'open');
    const closed = once(anonymous, 'close', { signal: AbortSignal.timeout(30_000) });
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      assert.deepEqual(await get('settings.local_access.get'), { localAccess: 'open' });
      assert.deepEqual(await invoke('settings.local_access.set', { localAccess: 'locked' }), { localAccess: 'locked' });
      assert.deepEqual(await get('settings.local_access.get'), { localAccess: 'locked' });
    });
    await closed;
    const token = page.getByLabel('MCP bearer token for this launch');
    assert.match(await token.inputValue(), /^[a-f0-9]{64}$/u);
    await page.getByRole('button', { name: 'Allow all local programs' }).click();
    await lock.waitFor();
    assert.equal(await token.count(), 0);
    await page.context().clearCookies();
    await lock.click();
    await token.waitFor();
    const cookies = await page.context().cookies(host.url);
    assert.ok(cookies.some((cookie) => cookie.httpOnly && cookie.sameSite === 'Strict'));
    await page.reload();
    await token.waitFor();
    await fixture.turn(async (turn) => {
      const { get, invoke } = subject(turn);
      assert.deepEqual(await get('settings.local_access.get'), { localAccess: 'locked' });
      assert.deepEqual(await invoke('settings.local_access.set', { localAccess: 'open' }), { localAccess: 'open' });
    });
    await lock.waitFor();
  });
