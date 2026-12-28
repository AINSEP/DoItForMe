import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { it, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { migrate } from '@jini-ai/db/migrate';
import { CommandRegistry, StaleInverseError } from '@difm/commands';
import { CalendarRefusal, type CalendarActions } from '@difm/contracts/calendar';
import { mountCalendar } from '../../../../plugins/agent/difm-calendar/src/adapters/index.mts';
import { calendarSteps, migrateCalendar, migrateCalendarCarry } from '../../../../plugins/agent/difm-calendar/src/adapters/schema.mts';
import { calendarStore } from '../../../../plugins/agent/difm-calendar/src/adapters/store.mts';
import { CalendarSidePanel } from '../../../../plugins/agent/difm-calendar/src/react/side-panel.tsx';
import { createTrashService } from './composition/bridges/admin-storage.ts';
import { command, userCall, type CommandCaller } from './commands/service.ts';
import { bindCalendar } from './composition/slices/calendar.ts';
import { migrateRouteSlugStorage } from './route-slug-migration.ts';
import { appSlugSources } from './route-slug-sources.ts';
import { openRouteSlugStore } from './route-slug-store.ts';
import { sqliteClient } from './sqlite-client.ts';

// Every event here is made up.
type Old = {
  id: string; title?: string; start?: string; end?: string; allDay?: number; timeZone?: string | null;
  location?: string | null; notes?: string | null; updated?: number | bigint; deleted?: number;
};
const saved = Date.parse('2026-04-01T12:00:00.000Z');
const day = { start: '2026-05-04T00:00:00Z', end: '2026-05-05T00:00:00Z' };

function insertOld(db: DatabaseSync, { id, title = 'Made-up ' + id, start = '2026-05-04T09:00:00Z', end = '2026-05-04T10:00:00Z',
  allDay = 0, timeZone = 'UTC', location = null, notes = null, updated = saved, deleted = 0 }: Old) {
  const values: SQLInputValue[] = [id, title, start, end, allDay, timeZone, location, notes, updated, deleted];
  db.prepare(`INSERT INTO difm_calendar_events (id, title, start, end, all_day, time_zone, location, notes, updated, deleted)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...values);
}

/** A file database holding what today's app leaves behind: the first ledger and the older table. */
async function oldDatabase(test: TestContext, rows: readonly Old[] = []) {
  const folder = mkdtempSync(path.join(tmpdir(), 'difm-carry-'));
  const file = path.join(folder, 'app.db');
  const db = new DatabaseSync(file);
  test.after(() => { db.close(); rmSync(folder, { recursive: true, force: true }); });
  await migrateCalendar(sqliteClient({ db, file }));
  for (const row of rows) insertOld(db, row);
  return { db, file };
}

/** One start of the app against the database. */
async function start({ db, file }: { db: DatabaseSync; file: string }, watch: () => void = () => {}) {
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {}, approve: async () => assert.fail('Unexpected approval'),
  });
  const trash = createTrashService({ db, retention: () => 'never', changed: () => {} });
  const invoke = <K extends keyof CalendarActions>(action: K, input: CalendarActions[K][0], caller: Partial<CommandCaller> = {}) =>
    registry.invoke('calendar.' + action, input ?? {}, { ...userCall(), ...caller } as CommandCaller) as Promise<CalendarActions[K][1]>;
  const mounting = mountCalendar({
    db, client: sqliteClient({ db, file }), changed: () => {}, command,
    registry: { register: (item) => { watch(); return registry.register(item); }, invoke: registry.invoke.bind(registry) },
    trash: { register: (name, collection) => { watch(); trash.register(name, collection); },
      move: trash.move.bind(trash), idFor: trash.idFor.bind(trash), restore: trash.restore.bind(trash) },
    refuse: (code) => new CalendarRefusal(code), stale: () => new StaleInverseError(), show: () => {},
    local: { tasks: () => [], schedules: () => [], recurrence: () => assert.fail('Unexpected schedule'), report: assert.fail },
  });
  return { registry, trash, invoke, mounting, read: () => invoke('read', day) };
}

async function open(database: { db: DatabaseSync; file: string }) {
  const app = await start(database);
  return { ...app, calendar: await app.mounting };
}

const newRows = (db: DatabaseSync) => db.prepare('SELECT * FROM agent_plugin_calendar_events ORDER BY id').all()
  .map((row) => ({ ...row }));
/** Every value of the older table with its SQL type, and the table's definition. */
function oldTable(db: DatabaseSync) {
  const columns = db.prepare('PRAGMA table_info(difm_calendar_events)').all().map((column) => String(column['name']));
  const rows = db.prepare(`SELECT rowid, ${columns.map((name) => `quote(${name})`).join(', ')} FROM difm_calendar_events ORDER BY rowid`).all();
  const schema = db.prepare("SELECT sql FROM sqlite_schema WHERE name = 'difm_calendar_events'").get();
  return JSON.stringify([schema, rows]);
}
const marker = (db: DatabaseSync) => db.prepare('SELECT * FROM difm_calendar_carry').all().map((row) => ({ ...row }));
const closed = (error: unknown) => error instanceof Error && error.name === 'CalendarCarryError'
  && /could not be carried over\. Nothing was lost\./u.test(error.message);

/** A database holding what the earlier app's own commands saved: edits, all-day events and Trash. */
function earlierDatabase(test: TestContext) {
  const folder = mkdtempSync(path.join(tmpdir(), 'difm-carry-'));
  const file = path.join(folder, 'app.db');
  const db = new DatabaseSync(file);
  test.after(() => { db.close(); rmSync(folder, { recursive: true, force: true }); });
  db.exec(readFileSync(path.join(import.meta.dirname, 'fixtures/calendar-before-jini.sql'), 'utf8'));
  return { db, file };
}

it('carries events saved by the earlier app, keeps them over a second start and keeps its Trash and links', async (test) => {
  const database = earlierDatabase(test);
  const { db } = database;
  const before = oldTable(db);
  const old = db.prepare('SELECT * FROM difm_calendar_events ORDER BY id').all().map((row) => ({ ...row }));
  assert.equal(old.length, 10);
  const linked = db.prepare("SELECT id, slug FROM route_record_slugs WHERE family = 'event' ORDER BY id").all();
  const expected = old.map((row) => ({
    id: row['id'], title: row['title'], start: row['start'], end: row['end'], all_day: row['all_day'],
    time_zone: row['time_zone'],
    location: row['location'] || null, notes: row['notes'] || null, etag: row['updated'],
    updated_at: new Date(Number(row['updated'])).toISOString(), deleted: Boolean(row['deleted']),
  }));
  const carried = () => newRows(db).map(({ workspace_id: _, recurrence, exceptions, created_at: __, deleted_at, ...row }) => {
    assert.deepEqual([recurrence, exceptions], [null, null]);
    return { ...row, deleted: deleted_at !== null };
  });

  const first = await open(database);
  assert.equal((await first.read()).carryOver, undefined);
  assert.deepEqual(carried(), expected);
  const [rows, written] = [newRows(db), marker(db)];

  const app = await open(database);
  assert.deepEqual([newRows(db), marker(db)], [rows, written]);
  const data = await app.read();
  assert.equal(data.carryOver, undefined);
  assert.deepEqual(data.entries.map((entry) => entry.title).sort(),
    old.filter((row) => !row['deleted']).map((row) => row['title']).sort());
  const links = openRouteSlugStore(db, appSlugSources.filter((source) => source.family === 'event'));
  for (const { id, slug } of linked) assert.equal(links.lookup('event', String(slug))?.id, id);
  assert.equal(oldTable(db), before);

  // The Trash entries the earlier app made still work.
  const trashed = (title: string) => app.trash.idFor('calendarEvent', String(old.find((row) => row['title'] === title)!['id']))!;
  const [timed, allDay] = [trashed('In the Trash'), trashed('All-day in the Trash')];
  assert.deepEqual(app.trash.restore([timed]).completed, [timed]);
  assert.deepEqual(app.trash.purge([allDay]).completed, [allDay]);
  const titles = (await app.read()).entries.map((entry) => entry.title);
  assert.ok(titles.includes('In the Trash'));
  assert.equal(newRows(db).length, 9);
  assert.deepEqual(db.prepare('SELECT * FROM difm_calendar_events ORDER BY id').all().map((row) => ({ ...row })),
    old.filter((row) => row['title'] !== 'All-day in the Trash'));
});

it('undoes an edit exactly, also on an event saved without a time zone, location or notes', async (test) => {
  const database = await oldDatabase(test, [{ id: 'bare', timeZone: null }]);
  const app = await open(database);
  const before = app.calendar.findEvent('bare')!;
  await app.invoke('update', { eventId: 'bare', etag: before.etag, location: 'Room 4', notes: 'N' }, { turn: 'edit' });
  await app.registry.undo({ ...userCall(), turn: 'undo' });
  const { etag: _, ...undone } = app.calendar.findEvent('bare')!;
  const { etag: __, ...original } = before;
  assert.deepEqual(undone, original);
});

it('copies timed and all-day events with their ids, revisions and times', async (test) => {
  const long = { title: 'é'.repeat(160), location: '場'.repeat(1024), notes: '📝'.repeat(4096) };
  const database = await oldDatabase(test, [
    { id: 'timed', title: 'Überprüfung – 会議 📅', timeZone: 'Europe/Berlin', location: 'Room 4', notes: 'Line\nbreak' },
    { id: 'all-day', allDay: 1, start: '2026-05-04', end: '2026-05-06', timeZone: 'Europe/Berlin' },
    { id: 'empty', timeZone: null, location: '', notes: '' },
    { id: 'null', timeZone: '', location: null, notes: null },
    { id: 'long', ...long },
    { id: 'gone', deleted: 1 },
  ]);
  const before = oldTable(database.db);
  await open(database);
  const rows = Object.fromEntries(newRows(database.db).map((row) => [row['id'], row]));
  const at = new Date(saved).toISOString();
  assert.deepEqual(rows['timed'], { workspace_id: 'difm', id: 'timed', title: 'Überprüfung – 会議 📅', start: '2026-05-04T09:00:00Z',
    end: '2026-05-04T10:00:00Z', all_day: 0, time_zone: 'Europe/Berlin', location: 'Room 4', notes: 'Line\nbreak', recurrence: null,
    exceptions: null, etag: saved, created_at: at, updated_at: at, deleted_at: null });
  // All-day events no longer keep a time zone.
  assert.deepEqual([rows['all-day']!['start'], rows['all-day']!['end'], rows['all-day']!['time_zone']], ['2026-05-04', '2026-05-06', 'Europe/Berlin']);
  for (const id of ['empty', 'null']) {
    assert.deepEqual([rows[id]!['time_zone'], rows[id]!['location'], rows[id]!['notes']], [null, null, null]);
  }
  assert.deepEqual([rows['long']!['title'], rows['long']!['location'], rows['long']!['notes']], Object.values(long));
  assert.equal(rows['gone']!['deleted_at'], at);
  assert.equal(oldTable(database.db), before);
  assert.deepEqual(marker(database.db).map(({ finished_at: _, legacy_snapshot: __, ...row }) => row), [{ workspace_id: 'difm', old_rows: 6,
    newest_updated: String(saved), refused: 0, refused_events: '[]' }]);
});

it('lists refused events with a reason, copies the good ones and keeps the list after a restart', async (test) => {
  const database = await oldDatabase(test, [
    { id: 'zero', updated: 0 }, { id: 'negative', updated: -5 }, { id: 'huge', updated: 9_223_372_036_854_775_807n },
    { id: 'beyond', updated: 8_000_000_000_000_000 }, { id: 'backwards', end: '2026-05-04T08:00:00Z' }, { id: 'good' },
  ]);
  const refused = [
    ...['beyond', 'huge', 'negative', 'zero'].map((id) => ({ title: 'Made-up ' + id, reason: 'Its last change date is not valid.' })),
    { title: 'Made-up backwards', reason: 'Its start and end do not make a valid time range.' },
  ];
  const before = oldTable(database.db);
  for (const run of ['first', 'second']) {
    const app = await open(database);
    const data = await app.read();
    assert.deepEqual(data.carryOver, { refused, olderVersionChanged: false }, run);
    assert.deepEqual(data.entries.map((entry) => entry.id), ['event:good'], run);
  }
  assert.equal(oldTable(database.db), before);
});

it('keeps refused titles out of assistant calendar reads and keeps them on the Calendar page', async (test) => {
  const database = await oldDatabase(test, [
    { id: 'trashed', timeZone: 'Mars/Olympus', deleted: 1 },
    { id: 'outside', timeZone: 'Mars/Olympus', start: day.end, end: '2026-05-05T01:00:00Z' },
    { id: 'visible' },
  ]);
  const app = await open(database);
  const visibleRange = { view: 'day', date: '2026-05-04', bounds: day } as const;
  const page = await app.invoke('range', visibleRange);
  assert.deepEqual(page.carryOver?.refused.map(({ title }) => title), ['Made-up outside', 'Made-up trashed']);

  const assistant = { actor: 'agent', origin: 'ai-run' } as const;
  for (const response of [
    await app.invoke('read', day, assistant),
    await app.invoke('refresh', {}, assistant),
    await app.invoke('range', visibleRange, assistant),
  ]) {
    assert.deepEqual(response, { bounds: day, entries: page.entries, canCreate: true, canUpdate: true });
    assert.deepEqual(response.entries.map(({ title }) => title), ['Made-up visible']);
  }
});

it('retries a refused event after the older app repairs it and keeps Jini edits', async (test) => {
  const database = await oldDatabase(test, [{ id: 'offset', timeZone: 'Mars/Olympus' }, { id: 'good' }]);
  const first = await open(database);
  assert.deepEqual((await first.read()).carryOver?.refused, [{ title: 'Made-up offset', reason: 'Its time zone is not supported yet.' }]);
  assert.equal(first.calendar.findEvent('offset'), undefined);
  await first.invoke('update', { eventId: 'good', etag: String(saved), title: 'Jini edit' });
  database.db.exec(`UPDATE difm_calendar_events SET time_zone = 'Europe/Berlin', updated = updated + 1 WHERE id = 'offset'`);
  const next = await open(database);
  assert.deepEqual((await next.read()).carryOver, { refused: [], olderVersionChanged: true });
  assert.equal(next.calendar.findEvent('offset')?.timeZone, 'Europe/Berlin');
  assert.equal(next.calendar.findEvent('good')?.title, 'Jini edit');
});

it('purges one refused legacy event through Trash and keeps its notice on rollback', async (test) => {
  const database = await oldDatabase(test, [{ id: 'offset', timeZone: 'Mars/Olympus' }, { id: 'other', timeZone: 'Mars/Olympus' }]);
  const { db } = database;
  const earlier = createTrashService({ db, retention: () => 'never', changed: () => {} });
  earlier.register('calendarEvent', {
    db, changed: () => {}, details: (id) => ({ title: 'Made-up ' + id, kind: 'Calendar event' }),
    remove: (id) => { db.prepare('UPDATE difm_calendar_events SET deleted = 1 WHERE id = ?').run(id); },
  });
  earlier.move('calendarEvent', ['offset', 'other'], { actor: 'user' });
  const app = await open(database);
  const id = app.trash.idFor('calendarEvent', 'offset')!;
  const before = oldTable(db);
  db.exec("CREATE TRIGGER stop BEFORE UPDATE ON difm_calendar_carry BEGIN SELECT RAISE(ABORT, 'stopped'); END");
  assert.equal(app.trash.purge([id]).failed.length, 1);
  assert.equal(oldTable(db), before);
  assert.equal(app.trash.idFor('calendarEvent', 'offset'), id);
  assert.equal((await app.read()).carryOver?.refused.length, 2);
  db.exec('DROP TRIGGER stop');
  assert.deepEqual(app.trash.purge([id]).completed, [id]);
  const remaining = { refused: [{ title: 'Made-up other', reason: 'Its time zone is not supported yet.' }], olderVersionChanged: false };
  assert.deepEqual((await app.read()).carryOver, remaining);
  assert.equal(app.trash.idFor('calendarEvent', 'offset'), undefined);
  assert.equal(db.prepare("SELECT 1 FROM difm_calendar_events WHERE id = 'offset'").get(), undefined);
  assert.deepEqual((await (await open(database)).read()).carryOver, remaining);
});

for (const [name, rows] of [['a fresh database', undefined], ['an empty older table', []]] as const) {
  it(`opens on ${name} without anything to report`, async (test) => {
    const database = await oldDatabase(test, rows ?? []);
    if (!rows) database.db.exec('DROP TABLE difm_calendar_events; DROP TABLE difm_calendar_visibility; DROP TABLE difm_calendar_migrations');
    const app = await open(database);
    assert.equal('carryOver' in await app.read(), false);
    assert.deepEqual(marker(database.db).map((row) => [row['old_rows'], row['newest_updated']]), [[0, null]]);
  });
}

it('restores and purges events that were in Trash before the move, after a restart', async (test) => {
  const database = await oldDatabase(test, [{ id: 'keep' }, { id: 'drop' }]);
  const { db } = database;
  // What today's app does when it moves an event to Trash.
  const earlier = createTrashService({ db, retention: () => 'never', changed: () => {} });
  earlier.register('calendarEvent', {
    db, changed: () => {}, details: (id) => ({ title: 'Made-up ' + id, kind: 'Calendar event' }),
    remove: (id) => { db.prepare('UPDATE difm_calendar_events SET deleted = 1, updated = updated + 1 WHERE id = ?').run(id); },
    restore: () => assert.fail('Unexpected restore'), purge: () => assert.fail('Unexpected purge'),
  });
  earlier.move('calendarEvent', ['keep', 'drop'], { actor: 'user' });
  const ids = { keep: earlier.idFor('calendarEvent', 'keep')!, drop: earlier.idFor('calendarEvent', 'drop')! };
  await open(database);
  const app = await open(database);
  assert.deepEqual((await app.read()).entries, []);
  assert.deepEqual(app.trash.restore([ids.keep]).completed, [ids.keep]);
  assert.deepEqual(app.trash.purge([ids.drop]).completed, [ids.drop]);
  assert.deepEqual((await app.read()).entries.map((entry) => entry.id), ['event:keep']);
  assert.deepEqual(newRows(db).map((row) => row['id']), ['keep']);
  assert.deepEqual(db.prepare('SELECT id, deleted FROM difm_calendar_events').all().map((row) => [row['id'], row['deleted']]), [['keep', 1]]);
});

it('edits, deletes, undoes and restores carried events without touching the older table', async (test) => {
  const database = await oldDatabase(test, [{ id: 'one', location: 'Room 4', notes: 'Bring the sample' }]);
  const before = oldTable(database.db);
  const app = await open(database);
  const etag = app.calendar.findEvent('one')!.etag;
  assert.equal(etag, String(saved));
  await app.invoke('update', { eventId: 'one', etag, title: 'Renamed', location: '', notes: '' }, { turn: 'edit' });
  const edited = app.calendar.findEvent('one')!;
  // A cleared location and notes read as absent.
  assert.deepEqual([edited.title, 'location' in edited, 'notes' in edited], ['Renamed', false, false]);
  await app.registry.undo({ ...userCall(), turn: 'undo' });
  const undone = app.calendar.findEvent('one')!;
  assert.deepEqual([undone.title, undone.location, undone.notes], ['Made-up one', 'Room 4', 'Bring the sample']);
  await app.invoke('delete', { eventId: 'one', etag: undone.etag }, { turn: 'delete' });
  assert.equal(app.calendar.findEvent('one'), undefined);
  await app.registry.undo({ ...userCall(), turn: 'undo-delete' });
  const restored = app.calendar.findEvent('one')!;
  const { trashId } = await app.invoke('delete', { eventId: 'one', etag: restored.etag });
  assert.deepEqual(app.trash.restore([trashId]).completed, [trashId]);
  assert.equal(app.calendar.findEvent('one')?.title, 'Made-up one');
  assert.equal(oldTable(database.db), before);
});

it('rolls back an interrupted copy and imports the older app’s edits and purges on retry', async (test) => {
  const database = await oldDatabase(test, [{ id: 'a' }, { id: 'b' }, { id: 'c', deleted: 1 }]);
  const { db } = database;
  calendarStore(db, { refuse: (code) => new CalendarRefusal(code), report: assert.fail });
  db.exec("CREATE TRIGGER stop BEFORE INSERT ON agent_plugin_calendar_events WHEN new.id = 'c' BEGIN SELECT RAISE(ABORT, 'stopped'); END");
  const stopped = await start(database);
  await assert.rejects(stopped.mounting, closed);
  assert.deepEqual([newRows(db), marker(db)], [[], []]);
  await assert.rejects(stopped.read());
  db.exec(`DROP TRIGGER stop;
    UPDATE difm_calendar_events SET title = 'Older edit', updated = updated + 1 WHERE id = 'a';
    DELETE FROM difm_calendar_events WHERE id = 'b';`);
  const app = await open(database);
  assert.deepEqual(newRows(db).map((row) => row['id']), ['a', 'c']);
  assert.equal(app.calendar.findEvent('a')?.title, 'Older edit');
  assert.equal('carryOver' in await app.read(), false);
});

it('keeps the Calendar closed when the marker cannot be written', async (test) => {
  const database = await oldDatabase(test, [{ id: 'a' }]);
  const { db, file } = database;
  await migrateCalendarCarry(sqliteClient({ db, file }));
  db.exec("CREATE TRIGGER stop BEFORE INSERT ON difm_calendar_carry BEGIN SELECT RAISE(ABORT, 'no room'); END");
  const before = oldTable(db);
  let opened = 0;
  const stopped = await start(database, () => { opened++; });
  await assert.rejects(stopped.mounting, closed);
  assert.deepEqual([opened, marker(db), newRows(db), oldTable(db)], [0, [], [], before]);
  db.exec('DROP TRIGGER stop');
  const app = await open(database);
  assert.deepEqual((await app.read()).entries.map((entry) => entry.id), ['event:a']);
});

it('registers no command or Trash collection until the copy and its marker are done', async (test) => {
  const database = await oldDatabase(test, [{ id: 'a' }, { id: 'b' }]);
  const seen: number[] = [];
  const app = await start(database, () => { seen.push(marker(database.db).length); });
  await assert.rejects(app.invoke('create', { title: 'Too early', start: '2026-05-04T09:00:00Z' }));
  await app.mounting;
  assert.ok(seen.length > 1);
  assert.ok(seen.every((count) => count === 1), String(seen));
  assert.deepEqual(newRows(database.db).map((row) => row['id']), ['a', 'b']);
});

it('copies nothing on a second start', async (test) => {
  const database = await oldDatabase(test, [{ id: 'a' }, { id: 'b' }]);
  const first = await open(database);
  await first.invoke('update', { eventId: 'a', etag: String(saved), title: 'Changed here' });
  const { trashId } = await first.invoke('delete', { eventId: 'b', etag: String(saved) });
  assert.deepEqual(first.trash.purge([trashId]).completed, [trashId]);
  assert.deepEqual(database.db.prepare('SELECT id FROM difm_calendar_events').all().map((row) => row['id']), ['a']);
  const rows = newRows(database.db);
  const written = marker(database.db);
  const app = await open(database);
  assert.deepEqual([newRows(database.db), marker(database.db)], [rows, written]);
  assert.equal('carryOver' in await app.read(), false);
});

for (const [change, sql] of [
  ['adds an event', null],
  ['edits an event in place', `UPDATE difm_calendar_events SET title = 'Older edit', updated = ${saved + 1000} WHERE id = 'a'`],
  ['deletes an event', `UPDATE difm_calendar_events SET deleted = 1, updated = ${saved + 1000} WHERE id = 'a'`],
  ['purges an event', "DELETE FROM difm_calendar_events WHERE id = 'a'"],
  ['replaces an event at the same row count and maximum revision', `
    DELETE FROM difm_calendar_events WHERE id = 'a';
    INSERT INTO difm_calendar_events (id, title, start, end, all_day, time_zone, updated)
    SELECT 'other', title, start, end, all_day, time_zone, updated FROM difm_calendar_events WHERE id = 'b';`],
] as const) {
  it(`warns and copies nothing after an older version ${change}`, async (test) => {
    const database = await oldDatabase(test, [{ id: 'a' }, { id: 'b' }]);
    await open(database);
    const rows = newRows(database.db);
    if (sql) database.db.exec(sql);
    else insertOld(database.db, { id: 'c', updated: saved + 1000 });
    const app = await open(database);
    assert.deepEqual((await app.read()).carryOver, { refused: [], olderVersionChanged: true });
    assert.deepEqual(newRows(database.db), rows);
  });
}

for (const steps of [1, 2]) {
  it(`upgrades a database at old step ${steps} through both ledgers`, async (test) => {
    const folder = mkdtempSync(path.join(tmpdir(), 'difm-carry-'));
    const file = path.join(folder, 'app.db');
    const db = new DatabaseSync(file);
    test.after(() => { db.close(); rmSync(folder, { recursive: true, force: true }); });
    await migrate({ kernel: sqliteKernel({ source: sqliteClient({ db, file }) }), ledgerTable: 'difm_calendar_migrations',
      steps: calendarSteps().slice(0, steps) }, { appName: 'DIFM Calendar', atomicity: 'batch', historyCheck: 'ordered-prefix' });
    insertOld(db, { id: 'early' });
    const app = await open({ db, file });
    assert.equal(app.calendar.findEvent('early')?.title, 'Made-up early');
    const count = (table: string) => db.prepare(`SELECT count(*) AS total FROM ${table}`).get()?.['total'];
    assert.deepEqual([count('difm_calendar_migrations'), count('difm_calendar_carry_migrations')], [3, 2]);
  });
}

it('keeps visibility choices and the links of carried events', async (test) => {
  const database = await oldDatabase(test, [{ id: 'linked', title: 'Made-up review' }]);
  const { db, file } = database;
  db.exec("INSERT INTO difm_calendar_visibility VALUES ('task', 0), ('schedule', 1)");
  await migrateRouteSlugStorage({ db, file });
  const older = openRouteSlugStore(db, [{ family: 'event', table: 'difm_calendar_events', title: 'row.title', when: 'row.deleted = 0' }]);
  const slug = older.lookup('event', 'linked')!.slug;
  const app = await open(database);
  assert.deepEqual((await app.invoke('context', undefined)).visibility, { task: false, event: true, schedule: true });
  const links = openRouteSlugStore(db, appSlugSources.filter((source) => source.family === 'event'));
  assert.deepEqual(links.lookup('event', slug), { id: 'linked', slug: 'made-up-review' });
});

it('leaves a database the released app still opens, with every old event', async (test) => {
  const database = await oldDatabase(test, [{ id: 'a' }, { id: 'b', allDay: 1, start: '2026-05-04', end: '2026-05-05' }]);
  const { db, file } = database;
  const app = await open(database);
  await app.invoke('delete', { eventId: 'a', etag: String(saved) });
  // The released app runs only the first ledger, then reads the older table with this query.
  await migrateCalendar(sqliteClient({ db, file }));
  const listed = db.prepare(`SELECT id FROM difm_calendar_events WHERE deleted = 0 AND ((all_day = 1 AND start < ? AND end > ?)
    OR (all_day = 0 AND julianday(start) < julianday(?) AND julianday(end) > julianday(?))) ORDER BY id`)
    .all('2026-05-05', '2026-05-04', day.end, day.start);
  assert.deepEqual(listed.map((row) => row['id']), ['a', 'b']);
});

it('changes all-day and back, taking the time zone of whoever makes the change', async (test) => {
  const database = await oldDatabase(test, [{ id: 'zoned', timeZone: 'Asia/Tokyo' }]);
  const app = await open(database);
  const change = (input: Omit<CalendarActions['update'][0], 'eventId' | 'etag'>) => app.invoke('update',
    { eventId: 'zoned', etag: app.calendar.findEvent('zoned')!.etag, ...input }, { timeZone: 'Europe/Berlin' });
  assert.equal((await change({ start: '2026-05-04', end: '2026-05-05' })).timeZone, 'Europe/Berlin');
  const timed = await change({ start: '2026-05-04T09:00', end: '2026-05-04T10:00' });
  assert.deepEqual([timed.timeZone, timed.start], ['Europe/Berlin', '2026-05-04T07:00:00.000Z']);
});

it('carries UTC offsets as zones, also in the short forms the earlier app accepted', async (test) => {
  const database = await oldDatabase(test, ['+02:00', '+0200', '+02', '-0530'].map((timeZone, index) => ({ id: 'z' + index, timeZone })));
  const before = oldTable(database.db);
  const app = await open(database);
  assert.equal((await app.read()).carryOver, undefined);
  assert.deepEqual(newRows(database.db).map((row) => row['time_zone']), ['+02:00', '+02:00', '+02:00', '-05:30']);
  assert.equal(oldTable(database.db), before);
  const made = await app.invoke('create', { title: 'Short offset', start: '2026-05-04T09:00', timeZone: '+0200' });
  assert.deepEqual([made.timeZone, made.start], ['+02:00', '2026-05-04T07:00:00.000Z']);
});

it('reuses the zone of an all-day event when nothing else names one', async (test) => {
  const database = await oldDatabase(test, [{ id: 'day', allDay: 1, start: '2026-05-04', end: '2026-05-05', timeZone: 'Asia/Tokyo' }]);
  const app = await open(database);
  const timed = await app.invoke('update', { eventId: 'day', etag: app.calendar.findEvent('day')!.etag,
    start: '2026-05-04T09:00:00Z', end: '2026-05-04T10:00:00Z' });
  assert.equal(timed.timeZone, 'Asia/Tokyo');
});

it('shows the notice only when there is something to report', (test) => {
  // The standalone tsx runner uses the classic JSX transform for plugin sources.
  const globals = Object.assign(globalThis, { React });
  test.after(() => Reflect.deleteProperty(globals, 'React'));
  const noop = () => {};
  const render = (carryOver?: CalendarActions['read'][1]['carryOver']) => renderToStaticMarkup(React.createElement(CalendarSidePanel, {
    data: { bounds: null, entries: [], canCreate: true, canUpdate: true, ...(carryOver && { carryOver }) },
    tab: 'events', select: noop, tabTo: noop, setVisibility: noop, edit: noop,
    ui: { useI18n: () => ({ t: (text: string) => text, locale: 'en-US' }) } as unknown as Parameters<typeof CalendarSidePanel>[0]['ui'],
  }));
  assert.doesNotMatch(render(), /difm-calendar-carry/u);
  const refused = render({ refused: [{ title: 'Made-up <review>', reason: 'Some of its details are not valid.' }], olderVersionChanged: false });
  assert.match(refused, /<details class="difm-calendar-carry" open=""><summary>Events not carried over \(1\)/u);
  assert.match(refused, /Made-up &lt;review&gt;<\/strong> Some of its details are not valid\./u);
  assert.doesNotMatch(refused, /older version/u);
  const older = render({ refused: [], olderVersionChanged: true });
  assert.match(older, /An older version of the app changed the calendar\./u);
  assert.doesNotMatch(older, /Events not carried over/u);
});

it('tells the page and the assistant in plain words why the Calendar stayed closed', async (test) => {
  const bundledDir = mkdtempSync(path.join(tmpdir(), 'difm-carry-plugin-'));
  test.after(() => rmSync(bundledDir, { recursive: true, force: true }));
  mkdirSync(path.join(bundledDir, 'difm-calendar'));
  const carry = pathToFileURL(path.resolve(import.meta.dirname, '../../../../plugins/agent/difm-calendar/src/adapters/carry.mts')).href;
  writeFileSync(path.join(bundledDir, 'difm-calendar', 'index.mjs'), `import { carryOverEvents } from ${JSON.stringify(carry)};
    export const calendarTurnRouting = { turn: () => '', move: '' };
    export const mountCalendar = () => carryOverEvents({ client: null });`);
  const reported: string[] = [];
  let handler: ((event: unknown, raw: unknown) => unknown) | undefined;
  const { binding, routing } = await bindCalendar({
    ports: { bundledDir, ipcMain: { handle: (_: string, listener: typeof handler) => { handler = listener; } },
      diagnostics: { record: ({ operation }: { operation: string }) => { reported.push(operation); } } },
    assertSender: () => {}, commands: { registry: {} }, integrations: { db: {}, file: ':memory:', tasks: {} }, schedules: {},
  } as unknown as Parameters<typeof bindCalendar>[0]);
  assert.equal(binding, undefined);
  assert.throws(() => handler!({}, { action: 'read' }), closed);
  assert.match(routing!.turn(null), /could not be carried over/u);
  assert.deepEqual(reported, ['calendar.load_plugin']);
});
