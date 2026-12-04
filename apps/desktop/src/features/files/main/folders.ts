import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { FileFolder } from '../contracts/index.ts';
import { sqliteTransaction } from '../../../main/sqlite-client.ts';
import type { TrashService } from '../../../main/trash/service.ts';

const schema = `
  CREATE TABLE IF NOT EXISTS file_folders (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT, color TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS file_placements (item_key TEXT NOT NULL, folder_id TEXT NOT NULL, placed INTEGER NOT NULL, PRIMARY KEY (item_key, folder_id)) STRICT;
  CREATE TABLE IF NOT EXISTS file_folder_labels (
    folder_id TEXT NOT NULL, label TEXT NOT NULL, PRIMARY KEY (folder_id, label)
  ) STRICT;
`;
type Row = { id: string; name: string; parentId: string | null; color: string | null; created: number; updated: number; live: number };
type Placement = { folderId: string; placed: number };
type Actor = Parameters<TrashService['move']>[2];

function statements(db: DatabaseSync, visibleSql: string) {
  return {
    all: db.prepare(`SELECT id, name, parent_id AS parentId, color, created, updated,
      ${visibleSql} AS live FROM file_folders ORDER BY name COLLATE NOCASE, id`),
    insert: db.prepare('INSERT INTO file_folders VALUES (?, ?, ?, ?, ?, ?)'),
    rename: db.prepare('UPDATE file_folders SET name = ?, updated = ? WHERE id = ?'),
    color: db.prepare('UPDATE file_folders SET color = ?, updated = ? WHERE id = ?'),
    parent: db.prepare('UPDATE file_folders SET parent_id = ?, updated = ? WHERE id = ?'),
    placements: db.prepare('SELECT item_key AS key, folder_id AS folderId, placed FROM file_placements ORDER BY placed DESC, folder_id'),
    labels: db.prepare('SELECT folder_id AS folderId, label FROM file_folder_labels ORDER BY label COLLATE NOCASE'),
    addLabel: db.prepare('INSERT OR IGNORE INTO file_folder_labels VALUES (?, ?)'),
    removeLabel: db.prepare('DELETE FROM file_folder_labels WHERE folder_id = ? AND label = ?'),
    place: db.prepare(`INSERT INTO file_placements VALUES (?, ?, ?)
      ON CONFLICT(item_key, folder_id) DO NOTHING`),
    unplace: db.prepare('DELETE FROM file_placements WHERE item_key = ?'),
    removePlacement: db.prepare('DELETE FROM file_placements WHERE item_key = ? AND folder_id = ?'),
    touch: db.prepare('UPDATE file_folders SET updated = ? WHERE id = ?'),
    subtree: db.prepare(`WITH RECURSIVE tree(id) AS (SELECT ? UNION SELECT f.id FROM file_folders f JOIN tree ON f.parent_id = tree.id)
      SELECT id FROM tree`),
    purgeFolder: db.prepare('DELETE FROM file_folders WHERE id = ?'),
    purgeLabels: db.prepare('DELETE FROM file_folder_labels WHERE folder_id = ?'),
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

function migrate(db: DatabaseSync) {
  db.exec(schema);
  const columns = db.prepare('PRAGMA table_info(file_placements)').all() as { name: string; pk: number }[];
  if (!columns.some(({ name, pk }) => name === 'folder_id' && pk)) {
    sqliteTransaction({ db, work: () => db.exec(`
      ALTER TABLE file_placements RENAME TO file_placements_legacy;
      ${schema}
      INSERT INTO file_placements SELECT item_key, folder_id, placed FROM file_placements_legacy;
      DROP TABLE file_placements_legacy;
    `) });
  }
  db.exec('CREATE INDEX IF NOT EXISTS file_placements_folder ON file_placements(folder_id)');
}

export function createFileFolders({ db, trash, changed, now = Date.now }: {
  db: DatabaseSync; trash: FileFolderTrash; changed: () => void; now?: () => number;
}) {
  migrate(db);
  const sql = statements(db, trash.visibleSql);
  trash.register({
    changed,
    // Purging a folder purges its subfolders; their items remain available in their source apps.
    beforePurge: (id) => {
      for (const { id: child } of sql.subtree.all(id) as { id: string }[]) {
        sql.purgePlacements.run(child);
        sql.purgeLabels.run(child);
        if (child !== id) sql.purgeFolder.run(child);
      }
    },
  });
  const list = () => {
    const labels = new Map<string, string[]>();
    for (const { folderId, label } of sql.labels.all() as { folderId: string; label: string }[]) {
      const tags = labels.get(folderId) ?? [];
      tags.push(label);
      labels.set(folderId, tags);
    }
    return visibleFolders(sql.all.all() as Row[]).map((folder) => ({ ...folder, tags: labels.get(folder.id) ?? [] }));
  };
  const writes = bindFolderWrites(sql, list, changed, now);
  const placements = (folders = list()) => {
    const visible = new Set(folders.map(({ id }) => id));
    const placed = new Map<string, Placement[]>();
    for (const { key, folderId, placed: at } of sql.placements.all() as (Placement & { key: string })[]) {
      if (!visible.has(folderId)) continue;
      const ids = placed.get(key) ?? [];
      ids.push({ folderId, placed: at });
      placed.set(key, ids);
    }
    return placed;
  };
  const remove = (ids: readonly string[], actor: Actor) => {
    for (const id of ids) writes.folder(id);
    trash.move('fileFolder', ids, actor);
    changed();
  };
  const edits = { sql, folder: writes.folder, now, changed };
  return { list, placements, place: bindPlacementWrite(db, edits, placements), remove, label: bindFolderLabels(edits), ...writes };
}

type FolderEdits = { sql: ReturnType<typeof statements>; folder: (id: string) => FileFolder; now: () => number; changed: () => void };

function removeFromPrevious(
  sql: FolderEdits['sql'], key: string, source: string | null | undefined, previous: Map<string, Placement[]>, affected: Set<string>,
) {
  if (source === null) return true;
  if (source === undefined) {
    if (sql.unplace.run(key).changes) for (const { folderId } of previous.get(key) ?? []) affected.add(folderId);
    return true;
  }
  if (!sql.removePlacement.run(key, source).changes) return false;
  affected.add(source);
  return true;
}

function bindPlacementWrite(db: DatabaseSync, { sql, folder, now, changed }: FolderEdits, placements: () => Map<string, Placement[]>) {
  // An omitted source replaces the placements for older callers. A null source adds a reference.
  return (keys: readonly string[], folderId: string | null, fromFolderId?: string | null) => {
    if (folderId) folder(folderId);
    if (fromFolderId) folder(fromFolderId);
    if (folderId === fromFolderId) return;
    const before = fromFolderId === undefined ? placements() : new Map<string, Placement[]>();
    const at = now();
    const affected = new Set<string>();
    sqliteTransaction({ db, work: () => {
      for (const key of new Set(keys)) {
        if (!removeFromPrevious(sql, key, fromFolderId, before, affected)) continue;
        if (folderId && sql.place.run(key, folderId, at).changes) affected.add(folderId);
      }
      for (const id of affected) sql.touch.run(at, id);
    } });
    if (affected.size) changed();
  };
}

function bindFolderLabels({ sql, folder, now, changed }: FolderEdits) {
  return (id: string, value: string, add: boolean) => {
    const tags = folder(id).tags ?? [];
    const existing = tags.find((tag) => tag.normalize('NFC').toLowerCase() === value.normalize('NFC').toLowerCase());
    if (add) {
      if (existing) return tags;
      if (tags.length >= 20) throw new Error('Use up to 20 labels.');
      sql.addLabel.run(id, value);
    } else {
      if (!existing) return tags;
      sql.removeLabel.run(id, existing);
    }
    sql.touch.run(now(), id);
    changed();
    return folder(id).tags ?? [];
  };
}

export type FileFolders = ReturnType<typeof createFileFolders>;
