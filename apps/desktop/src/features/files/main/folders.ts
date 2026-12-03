import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { FileFolder } from '../contracts/index.ts';
import { sqliteTransaction } from '../../../main/sqlite-client.ts';
import type { TrashService } from '../../../main/trash/service.ts';

const schema = `
  CREATE TABLE IF NOT EXISTS file_folders (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT, color TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS file_placements (item_key TEXT PRIMARY KEY, folder_id TEXT NOT NULL, placed INTEGER NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS file_placements_folder ON file_placements(folder_id);
`;
type Row = { id: string; name: string; parentId: string | null; color: string | null; created: number; updated: number; live: number };
type Actor = Parameters<TrashService['move']>[2];

function statements(db: DatabaseSync, visibleSql: string) {
  return {
    all: db.prepare(`SELECT id, name, parent_id AS parentId, color, created, updated,
      ${visibleSql} AS live FROM file_folders ORDER BY name COLLATE NOCASE, id`),
    insert: db.prepare('INSERT INTO file_folders VALUES (?, ?, ?, ?, ?, ?)'),
    rename: db.prepare('UPDATE file_folders SET name = ?, updated = ? WHERE id = ?'),
    color: db.prepare('UPDATE file_folders SET color = ?, updated = ? WHERE id = ?'),
    parent: db.prepare('UPDATE file_folders SET parent_id = ?, updated = ? WHERE id = ?'),
    placements: db.prepare('SELECT item_key AS key, folder_id AS folderId FROM file_placements'),
    place: db.prepare(`INSERT INTO file_placements VALUES (?, ?, ?)
      ON CONFLICT(item_key) DO UPDATE SET folder_id = excluded.folder_id, placed = excluded.placed`),
    unplace: db.prepare('DELETE FROM file_placements WHERE item_key = ?'),
    subtree: db.prepare(`WITH RECURSIVE tree(id) AS (SELECT ? UNION SELECT f.id FROM file_folders f JOIN tree ON f.parent_id = tree.id)
      SELECT id FROM tree`),
    purgeFolder: db.prepare('DELETE FROM file_folders WHERE id = ?'),
    purgePlacements: db.prepare('DELETE FROM file_placements WHERE folder_id = ?'),
  };
}

/** Folders whose own row and every ancestor row are live. A missing ancestor (purged) puts a folder at the top. */
function visibleFolders(rows: Row[]): FileFolder[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const visible = (row: Row, seen = new Set<string>()): boolean => {
    if (!row.live || seen.has(row.id)) return false;
    seen.add(row.id);
    const parent = row.parentId ? byId.get(row.parentId) : undefined;
    return !parent || visible(parent, seen);
  };
  return rows.filter((row) => visible(row)).map(({ id, name, parentId, color, created, updated }) => ({
    id, name, parentId: parentId && byId.has(parentId) ? parentId : null, ...(color ? { color } : {}), created, updated,
  }));
}

export function uniqueFolderName(siblings: readonly Pick<FileFolder, 'name'>[], name: string) {
  const taken = new Set(siblings.map((folder) => folder.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let index = 2; ; index++) if (!taken.has(`${name} ${index}`.toLowerCase())) return `${name} ${index}`;
}

function bindFolderWrites(sql: ReturnType<typeof statements>, list: () => FileFolder[], changed: () => void, now: () => number) {
  const folder = (id: string) => {
    const found = list().find((item) => item.id === id);
    if (!found) throw new Error('This folder is unavailable.');
    return found;
  };
  const siblingClash = (parentId: string | null, name: string, except?: string) => list()
    .some((item) => item.parentId === parentId && item.id !== except && item.name.toLowerCase() === name.toLowerCase());
  const create = ({ name, parentId = null, color }: { name: string; parentId?: string | null; color?: string }) => {
    if (parentId) folder(parentId);
    if (siblingClash(parentId, name)) throw new Error('A folder with this name is already here.');
    const id = randomUUID();
    const at = now();
    sql.insert.run(id, name, parentId, color ?? null, at, at);
    changed();
    return folder(id);
  };
  const rename = ({ id, name }: { id: string; name: string }) => {
    const current = folder(id);
    if (siblingClash(current.parentId, name, id)) throw new Error('A folder with this name is already here.');
    sql.rename.run(name, now(), id);
    changed();
    return folder(id);
  };
  const move = ({ id, parentId }: { id: string; parentId: string | null }) => {
    const current = folder(id);
    if (parentId) {
      folder(parentId);
      const inside = (sql.subtree.all(id) as { id: string }[]).some((row) => row.id === parentId);
      if (inside) throw new Error('A folder cannot move inside itself.');
    }
    if (siblingClash(parentId, current.name, id)) throw new Error('A folder with this name is already there.');
    sql.parent.run(parentId, now(), id);
    changed();
    return folder(id);
  };
  const color = ({ id, color: value }: { id: string; color: string | null }) => {
    folder(id);
    sql.color.run(value, now(), id);
    changed();
    return folder(id);
  };
  return { folder, create, rename, move, color };
}

export type FileFolderTrash = {
  move: TrashService['move'];
  visibleSql: string;
  register: (options: { changed: () => void; beforePurge: (id: string) => void }) => void;
};

export function createFileFolders({ db, trash, changed, now = Date.now }: {
  db: DatabaseSync; trash: FileFolderTrash; changed: () => void; now?: () => number;
}) {
  db.exec(schema);
  const sql = statements(db, trash.visibleSql);
  trash.register({
    changed,
    // Purging a folder purges its subfolders; their items return to the top level ("Unfiled").
    beforePurge: (id) => {
      for (const { id: child } of sql.subtree.all(id) as { id: string }[]) {
        sql.purgePlacements.run(child);
        if (child !== id) sql.purgeFolder.run(child);
      }
    },
  });
  const list = () => visibleFolders(sql.all.all() as Row[]);
  const writes = bindFolderWrites(sql, list, changed, now);
  /** Placements whose folder is visible; anything else counts as unfiled. */
  const placements = () => {
    const visible = new Set(list().map(({ id }) => id));
    const placed = new Map<string, string>();
    for (const { key, folderId } of sql.placements.all() as { key: string; folderId: string }[]) {
      if (visible.has(folderId)) placed.set(key, folderId);
    }
    return placed;
  };
  const place = (keys: readonly string[], folderId: string | null) => {
    if (folderId) writes.folder(folderId);
    sqliteTransaction({ db, work: () => {
      for (const key of new Set(keys)) {
        if (folderId) sql.place.run(key, folderId, now());
        else sql.unplace.run(key);
      }
    } });
    changed();
  };
  const remove = (ids: readonly string[], actor: Actor) => {
    for (const id of ids) writes.folder(id);
    trash.move('fileFolder', ids, actor);
    changed();
  };
  return { list, placements, place, remove, ...writes };
}

export type FileFolders = ReturnType<typeof createFileFolders>;
