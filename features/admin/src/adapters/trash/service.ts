import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CommandRefusal } from '@difm/commands';
import type { TrashActor, TrashAudit, TrashFilter, TrashItem, TrashResult, TrashRetention } from '@difm/contracts';
import { sqliteTransaction } from './transaction.ts';

const day = 86_400_000;
const schema = `
  CREATE TABLE IF NOT EXISTS trash_items (
    id TEXT PRIMARY KEY, collection TEXT NOT NULL, record_id TEXT NOT NULL, kind TEXT NOT NULL,
    title TEXT NOT NULL, slug TEXT, deleted_at INTEGER NOT NULL, purge_at INTEGER, snapshot TEXT
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS trash_live_marker ON trash_items(collection, record_id) WHERE snapshot IS NULL;
  CREATE INDEX IF NOT EXISTS trash_due ON trash_items(purge_at) WHERE purge_at IS NOT NULL;
  CREATE TABLE IF NOT EXISTS trash_audit (
    id TEXT PRIMARY KEY, record_id TEXT NOT NULL, kind TEXT NOT NULL, deleted_at INTEGER NOT NULL, deleted_by TEXT NOT NULL
  ) STRICT;
`;

/** SQL fragment for adapters that keep the original record and child rows in place. */
export function liveRecord(collection: string, recordId: string) {
  return `NOT EXISTS (SELECT 1 FROM trash_items tr WHERE tr.collection = '${collection}' AND tr.record_id = ${recordId} AND tr.snapshot IS NULL)`;
}

export function initializeTrash(db: DatabaseSync) { db.exec(schema); }

type StoredItem = Omit<TrashItem, 'daysLeft' | 'deletedBy'> & { snapshot: string | null; collection: string; deletedBy: string };
type Details = { title: string | null; kind: string; slug?: string | null };
type Collection = {
  db: DatabaseSync;
  details: (id: string) => Details | undefined;
  remove?: (id: string) => string | undefined | void;
  restore?: (item: StoredItem) => void;
  purge?: (item: StoredItem) => void;
  changed?: () => void;
  ownerOnlyRestore?: boolean;
};

function repository(db: DatabaseSync) {
  initializeTrash(db);
  const entries = `SELECT t.id, collection, t.record_id AS recordId, t.kind, title, slug, snapshot,
    t.deleted_at AS deletedAt, purge_at AS purgeAt, deleted_by AS deletedBy
    FROM trash_items t JOIN trash_audit a ON t.id = a.id`;
  const find = db.prepare(entries + ' WHERE t.id = ?');
  const list = db.prepare(entries);
  const due = db.prepare(entries + ' WHERE purge_at <= ? ORDER BY purge_at, t.id');
  const existing = db.prepare('SELECT id FROM trash_items WHERE collection = ? AND record_id = ? AND snapshot IS NULL');
  const insert = db.prepare('INSERT INTO trash_items VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const log = db.prepare('INSERT INTO trash_audit VALUES (?, ?, ?, ?, ?)');
  const audit = db.prepare(`SELECT id, record_id AS recordId, kind, deleted_at AS deletedAt, deleted_by AS deletedBy
    FROM trash_audit WHERE id = ?`);
  const remove = db.prepare('DELETE FROM trash_items WHERE id = ?');
  return { db, find, list, due, existing, insert, log, audit, remove };
}

function display({ snapshot: _snapshot, collection: _collection, deletedBy, ...item }: StoredItem, now: number): TrashItem {
  return { ...item, deletedBy: JSON.parse(deletedBy) as TrashActor,
    daysLeft: item.purgeAt === null ? null : Math.max(0, Math.ceil((item.purgeAt - now) / day)) };
}

type Storage = {
  repositories: Map<DatabaseSync, ReturnType<typeof repository>>;
  collections: Map<string, Collection>;
  changed: () => void;
};

function bindMove({ repositories, collections, changed, now, retention }: Storage & { now: () => number; retention: () => TrashRetention }) {
  return (name: string, ids: readonly string[], actor: TrashActor, verify?: () => void) => {
    if (!ids.length) return;
    const collection = collections.get(name);
    if (!collection) throw new Error('This record type is unavailable in Trash.');
    const repo = repositories.get(collection.db)!;
    const deletedAt = now();
    const days = retention();
    const purgeAt = days === 'never' ? null : deletedAt + days * day;
    const deletedBy = JSON.stringify({ actor: actor.actor, turn: actor.turn, operationId: actor.operationId });
    let moved = false;
    sqliteTransaction({ db: repo.db, work: () => {
      verify?.();
      for (const recordId of new Set(ids)) {
        if (repo.existing.get(name, recordId)) continue;
        const item = collection.details(recordId);
        // A wrong or stale ID is the caller's input, not an app incident.
        if (!item) throw new CommandRefusal('INPUT', 'This item is unavailable.');
        const snapshot = collection.remove?.(recordId) ?? null;
        const id = randomUUID();
        repo.log.run(id, recordId, item.kind, deletedAt, deletedBy);
        repo.insert.run(id, name, recordId, item.kind, item.title?.trim() || 'Untitled', item.slug ?? null, deletedAt, purgeAt, snapshot);
        moved = true;
      }
    } });
    if (moved) { collection.changed?.(); changed(); }
  };
}

function forCalendarDay(filter: TrashFilter, now: number) {
  if (!filter.deletedDay) return () => true;
  const format = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: filter.timeZone });
  const dateKey = (at: number) => {
    const parts = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, value]));
    return `${parts['year']}-${parts['month']}-${parts['day']}`;
  };
  const today = Date.parse(dateKey(now) + 'T00:00:00.000Z');
  const key = new Date(today - (filter.deletedDay === 'yesterday' ? day : 0)).toISOString().slice(0, 10);
  return (at: number) => dateKey(at) === key;
}

function bindTrashReads({ repositories, collections, now }: Omit<Storage, 'changed'> & { now: () => number }) {
  // Unregistered collections have no store to restore or purge. Keep their data in place.
  const registered = (item: StoredItem) => collections.has(item.collection);
  const list = (filter: TrashFilter = {}) => {
    const at = now();
    const matchesDay = forCalendarDay(filter, at);
    const query = filter.query?.trim().toLowerCase();
    const after = filter.deletedAfter ? Date.parse(filter.deletedAfter) : -Infinity;
    const before = filter.deletedBefore ? Date.parse(filter.deletedBefore) : Infinity;
    return [...repositories.values()].flatMap((repo) => (repo.list.all() as StoredItem[]))
      .filter(registered)
      .filter((item) => (!filter.kind || item.kind.toLowerCase() === filter.kind.toLowerCase())
        && matchesDay(item.deletedAt) && item.deletedAt >= after && item.deletedAt < before
        && (!query || [item.title, item.kind, item.slug, item.recordId].some((value) => value?.toLowerCase().includes(query))))
      .sort((a, b) => b.deletedAt - a.deletedAt || a.id.localeCompare(b.id))
      .map((item) => display(item, at));
  };
  const due = () => [...repositories.values()].flatMap((repo) => (repo.due.all(now()) as StoredItem[]).filter(registered).map(({ id }) => id));
  const audit = (id: string): TrashAudit | null => {
    for (const repo of repositories.values()) {
      const row = repo.audit.get(id) as (Omit<TrashAudit, 'deletedBy'> & { deletedBy: string }) | undefined;
      if (row) return { ...row, deletedBy: JSON.parse(row.deletedBy) as TrashActor };
    }
    return null;
  };
  return { list, due, audit };
}

function catalogTrashFailure(error: unknown) {
  return error instanceof Error && !(error as NodeJS.ErrnoException).code ? error.message : 'The item could not be changed.';
}

function bindTrashChanges({ repositories, collections, changed }: Storage) {
  const find = (id: string) => {
    for (const repo of repositories.values()) {
      const item = repo.find.get(id) as StoredItem | undefined;
      if (item) return { item, repo };
    }
    return undefined;
  };
  const changeOne = (id: string, action: 'restore' | 'purge', actor: TrashActor['actor']) => {
    const record = find(id);
    if (!record) throw new Error('This item is no longer in Trash.');
    const { item, repo } = record;
    const collection = collections.get(item.collection);
    if (!collection) throw new Error('The original record store is unavailable.');
    if (action === 'restore' && actor === 'agent' && collection.ownerOnlyRestore) {
      throw new Error('Restore this item from Administration → Trash.');
    }
    sqliteTransaction({ db: repo.db, work: () => {
      collection[action]?.(item);
      repo.remove.run(id);
    } });
    return collection;
  };
  const changeItems = (ids: readonly string[], action: 'restore' | 'purge', actor: TrashActor['actor'] = 'user'): TrashResult => {
    const outcome: TrashResult = { completed: [], failed: [] };
    const affected = new Set<Collection>();
    for (const id of new Set(ids)) {
      try {
        affected.add(changeOne(id, action, actor));
        outcome.completed.push(id);
      } catch (error) {
        outcome.failed.push({ id, message: catalogTrashFailure(error) });
      }
    }
    for (const collection of affected) collection.changed?.();
    if (affected.size) changed();
    return outcome;
  };
  return { restore: (ids: string[], actor?: TrashActor['actor']) => changeItems(ids, 'restore', actor), purge: (ids: string[]) => changeItems(ids, 'purge') };
}

export function createTrashService({ db, retention, changed, now = Date.now }: {
  db: DatabaseSync; retention: () => TrashRetention; changed: () => void; now?: () => number;
}) {
  const repositories = new Map([[db, repository(db)]]);
  const collections = new Map<string, Collection>();
  const register = (name: string, collection: Collection) => {
    if (collections.has(name)) throw new Error('Duplicate Trash collection.');
    if (!repositories.has(collection.db)) repositories.set(collection.db, repository(collection.db));
    collections.set(name, collection);
  };
  const idFor = (name: string, recordId: string) => {
    const collection = collections.get(name);
    const row = collection && repositories.get(collection.db)?.existing.get(name, recordId);
    return row?.['id'] as string | undefined;
  };
  return { register, idFor, retention, move: bindMove({ repositories, collections, now, retention, changed }),
    ...bindTrashReads({ repositories, collections, now }), ...bindTrashChanges({ repositories, collections, changed }) };
}

export type TrashService = ReturnType<typeof createTrashService>;
