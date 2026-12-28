import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { registerCalendar, type CalendarTrash } from '../tools/index.mts';
import { carryOverEvents, purgeLegacyEvent } from './carry.mts';
import { migrateCalendar } from './schema.mts';
import { calendarStore, collection } from './store.mts';

type Ports = Omit<Parameters<typeof registerCalendar>[0], 'store' | 'newId' | 'trash' | 'carried'> & {
  db: DatabaseSync;
  client: Parameters<typeof migrateCalendar>[0];
  report?(failure: { operation: string; error: unknown }): void;
  trash: CalendarTrash & { register(name: string, collection: {
    db: DatabaseSync; changed(): void; details(id: string): { title: string; kind: string } | undefined;
    remove(id: string): void; restore(item: { recordId: string }): void; purge(item: { recordId: string }): void;
  }): void };
};

export async function mountCalendar({ db, client, report, ...ports }: Ports) {
  await migrateCalendar(client);
  const store = calendarStore(db, { refuse: ports.refuse, report: (error) => report?.({ operation: 'calendar.skipped_event', error }) });
  // Nothing may write to the new table until the saved events are in it.
  const carried = await carryOverEvents({ db, client, importEvents: store.importEvents });
  const legacyTombstone = db.prepare('SELECT 1 FROM difm_calendar_events WHERE id = ? AND deleted = 1');
  ports.trash.register(collection, {
    db, changed: ports.changed,
    details: (id) => { const event = store.get(id); if (event) return { title: event.title, kind: 'Calendar event' }; },
    remove: store.remove,
    restore: ({ recordId }) => { store.restore(recordId); },
    purge: ({ recordId }) => {
      store.purge(recordId, Boolean(legacyTombstone.get(recordId)));
      purgeLegacyEvent(db, recordId);
    },
  });
  return registerCalendar({ ...ports, store, carried, newId: randomUUID });
}
