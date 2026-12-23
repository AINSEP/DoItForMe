import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { it, type TestContext } from 'node:test';
import { CommandRegistry, StaleInverseError } from '@difm/commands';
import { CalendarRefusal, type CalendarActions } from '@difm/contracts/calendar';
import { mountCalendar } from '../../../../plugins/agent/difm-calendar/src/adapters/index.mts';
import { createTrashService } from './composition/bridges/admin-storage.ts';
import { command, userCall, type CommandCaller } from './commands/service.ts';
import { migrateRouteSlugStorage } from './route-slug-migration.ts';
import { appSlugSources } from './route-slug-sources.ts';
import { openRouteSlugStore } from './route-slug-store.ts';
import { sqliteClient } from './sqlite-client.ts';

const day = { start: '2026-05-04T00:00:00Z', end: '2026-05-05T00:00:00Z' };

async function harness(test: TestContext) {
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {}, approve: async () => assert.fail('Unexpected approval'),
  });
  const published: string[] = [];
  const changed = () => { published.push('calendar'); };
  const trash = createTrashService({ db, retention: () => 'never', changed: () => {} });
  const calendar = await mountCalendar({
    db, registry, command, client: sqliteClient({ db, file: ':memory:' }), trash, changed,
    refuse: (code) => new CalendarRefusal(code), stale: () => new StaleInverseError(), show: () => {},
    local: { tasks: () => [], schedules: () => [], recurrence: () => assert.fail('Unexpected schedule'), report: assert.fail },
  });
  const invoke = <K extends keyof CalendarActions>(action: K, input: CalendarActions[K][0]) =>
    registry.invoke('calendar.' + action, input, userCall()) as Promise<CalendarActions[K][1]>;
  const create = () => invoke('create', { title: 'Made-up review', start: '2026-05-04T09:00:00Z' });
  return { db, registry, trash, calendar, published, invoke, create };
}

it('leaves the event live at its old revision and publishes nothing when a Trash move rolls back', async (test) => {
  const { db, trash, calendar, published, create } = await harness(test);
  const event = await create();
  published.length = 0;
  db.exec("CREATE TRIGGER refuse_trash BEFORE INSERT ON trash_items BEGIN SELECT RAISE(ABORT, 'no room'); END");
  assert.throws(() => trash.move('calendarEvent', [event.eventId], { actor: 'user' }), /no room/u);
  assert.equal(calendar.findEvent(event.eventId)?.etag, event.etag);
  assert.deepEqual(published, []);
});

it('restores and purges a deleted event through Trash', async (test) => {
  const { db, trash, calendar, invoke, create } = await harness(test);
  const event = await create();
  const first = await invoke('delete', { eventId: event.eventId, etag: event.etag });
  assert.equal(calendar.findEvent(event.eventId), undefined);
  assert.deepEqual(trash.restore([first.trashId]).completed, [first.trashId]);
  const restored = calendar.findEvent(event.eventId)!;
  assert.notEqual(restored.etag, event.etag);
  const second = await invoke('delete', { eventId: event.eventId, etag: restored.etag });
  assert.deepEqual(trash.purge([second.trashId]).completed, [second.trashId]);
  assert.equal(db.prepare('SELECT count(*) AS total FROM agent_plugin_calendar_events').get()?.total, 0);
});

it('refuses a stale revision with the app refusal code', async (test) => {
  const { invoke, create } = await harness(test);
  const { eventId, etag } = await create();
  await invoke('update', { eventId, etag, title: 'Renamed' });
  const refusal = (code: CalendarRefusal['code']) => (error: unknown) => error instanceof CalendarRefusal && error.code === code;
  await assert.rejects(invoke('update', { eventId, etag, title: 'Too late' }), refusal('CHANGED'));
  await assert.rejects(invoke('delete', { eventId, etag }), refusal('CHANGED'));
  await assert.rejects(invoke('delete', { eventId: 'missing', etag }), refusal('NOT_FOUND'));
});

it('undoes an edit that added a location and notes, and refuses once the event changed again', async (test) => {
  const { db, registry, calendar, create } = await harness(test);
  const { eventId, etag } = await create();
  const update = (turn: string, input: object) => registry.invoke('calendar.update', input, { ...userCall(), turn }) as
    Promise<CalendarActions['update'][1]>;
  await update('first', { eventId, etag, location: 'Room 4', notes: 'Bring the sample' });
  await registry.undo({ ...userCall(), turn: 'undo' });
  const undone = calendar.findEvent(eventId)!;
  assert.deepEqual([undone.location, undone.notes], [undefined, undefined]);
  await update('second', { eventId, etag: undone.etag, title: 'Second edit' });
  // Another writer changes the event, so undo must not write over it.
  db.prepare("UPDATE agent_plugin_calendar_events SET title = 'Elsewhere', etag = etag + 1").run();
  const result = await registry.undo({ ...userCall(), turn: 'undo-again' });
  assert.deepEqual([result.undone, result.skipped.map(({ status }) => status)], [[], ['stale']]);
  assert.equal(calendar.findEvent(eventId)?.title, 'Elsewhere');
});

it('gives events readable addresses on a database that already watched the older table', async (test) => {
  const { db, create } = await harness(test);
  await migrateRouteSlugStorage({ db, file: ':memory:' });
  openRouteSlugStore(db, [{ family: 'event', table: 'difm_calendar_events', title: 'row.title', when: 'row.deleted = 0' }]);
  const event = await create();
  const store = openRouteSlugStore(db, appSlugSources);
  assert.equal(store.lookup('event', event.eventId)?.slug, 'made-up-review');
});
