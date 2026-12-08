import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { registerCalendar, type CalendarTrash } from '../tools/index.mts';
import { migrateCalendar } from './schema.mts';
import { calendarStore, collection } from './store.mts';

type Ports = Omit<Parameters<typeof registerCalendar>[0], 'store' | 'newId' | 'trash'> & {
  db: DatabaseSync;
  client: Parameters<typeof migrateCalendar>[0];
  trash: CalendarTrash & { register(name: string, collection: {
    db: DatabaseSync; changed(): void; details(id: string): { title: string; kind: string } | undefined;
    remove(id: string): void; restore(item: { recordId: string }): void; purge(item: { recordId: string }): void;
  }): void };
};

export async function mountCalendar({ db, client, ...ports }: Ports) {
  await migrateCalendar(client);
  const store = calendarStore(db, randomUUID);
  const rowOf = (id: string) => {
    const row = store.get(id);
    if (!row) throw ports.refuse('NOT_FOUND');
    return row;
  };
  ports.trash.register(collection, {
    db, changed: ports.changed,
    details: (id) => { const row = store.get(id); if (row && !row.deleted) return { title: row.title, kind: 'Calendar event' }; },
    remove: (id) => { store.remove(rowOf(id)); },
    restore: ({ recordId }) => { store.restore(rowOf(recordId)); },
    purge: ({ recordId }) => { store.purge(rowOf(recordId)); },
  });
  return registerCalendar({ ...ports, store, newId: randomUUID });
}
