import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { registerCalendar, type CalendarTrash } from '../tools/index.mts';
import { migrateCalendar } from './schema.mts';
import { calendarStore, collection } from './store.mts';
import { startSync, type SyncPorts } from './sync.mts';

type Ports = Omit<Parameters<typeof registerCalendar>[0], 'store' | 'newId' | 'sync' | 'trash'> & Omit<SyncPorts, 'store' | 'remoteDelete'> & {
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
  const sync = startSync({ ...ports, store, remoteDelete: (id) => ports.trash.move(collection, [id], { actor: 'system', turn: 'Calendar sync' }) });
  const rowOf = (id: string) => {
    const row = store.get(id);
    if (!row) throw ports.refuse('NOT_FOUND');
    return row;
  };
  ports.trash.register(collection, {
    db, changed: () => { ports.changed(); sync.kick(); },
    details: (id) => { const row = store.get(id); if (row && !row.deleted) return { title: row.title, kind: 'Calendar event' }; },
    remove: (id) => { store.remove(rowOf(id)); },
    restore: ({ recordId }) => { store.restore(rowOf(recordId)); },
    purge: ({ recordId }) => { store.purge(rowOf(recordId)); },
  });
  const calendar = registerCalendar({ ...ports, store, sync, newId: randomUUID });
  return { ...calendar, close: sync.close };
}
