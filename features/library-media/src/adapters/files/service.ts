import { CommandRefusal } from '@difm/commands';
import type { TrashActor } from '@difm/contracts';
import type { FileRenames, FilesDatabase, FilesReporter, FilesTransaction } from './ports.js';
import type { Library } from '../../core/index.js';
import type { FileEntry, FileFolder, FilesSnapshot } from '@difm/contracts/files';
import type { OfficeCommand, OfficeItem } from '@difm/contracts';
import type { LibraryFileStore } from '../../core/index.js';
import { createFileCatalog, libraryEntry, type CatalogVisibility, type FileCatalog } from './catalog.js';
import { createFileFolders, type FileFolderTrash, type FileFolders } from './folders.js';
import { keepExtension } from '../../core/file-name.js';

export type OfficePort = {
  request: (command: OfficeCommand) => Promise<unknown>;
  item: (id: string) => OfficeItem;
  find: (id: string) => OfficeItem | undefined;
};
export type FilesPorts = {
  db: FilesDatabase; transaction: FilesTransaction; library: Library; files: LibraryFileStore; trash: FileFolderTrash; visibility: CatalogVisibility; renames: FileRenames; report?: FilesReporter;
  office: OfficePort; changed: () => void;
};

/** "Work/Receipts" for a folder id; the top level is "Files". */
export function folderPath(folders: readonly FileFolder[], id: string | null) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const names: string[] = [];
  for (let current = id ? byId.get(id) : undefined; current && names.length < 64; current = current.parentId ? byId.get(current.parentId) : undefined) {
    names.unshift(current.name);
  }
  return names.join('/');
}

function copyName(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)} copy${name.slice(dot)}` : `${name} copy`;
}

function bindItemWrites({ library, files, trash, renames, office }: FilesPorts, find: (key: string) => Omit<FileEntry, 'folderId'>) {
  const rename = async (key: string, name: string) => {
    const entry = find(key);
    if (!entry.can.rename) throw new CommandRefusal('INPUT', 'Rename this item in its own app.');
    if (entry.type === 'library') return library.rename({ id: entry.id, name: keepExtension(entry.name, name) });
    if (entry.type === 'office') {
      const { revision } = office.item(entry.id);
      return office.request({ type: 'rename', id: entry.id, revision, title: name.slice(0, 120) });
    }
    const deck = await renames.readDeck(entry.id);
    return renames.renameDeck({ id: entry.id, revision: deck.revision, title: name.slice(0, 120) });
  };
  const duplicate = async (key: string): Promise<string> => {
    const entry = find(key);
    if (entry.type === 'library') {
      const item = library.get({ id: entry.id });
      if (!item) throw new CommandRefusal('INPUT', 'This item is unavailable.');
      const copy = await library.save({ name: copyName(item.name), tags: item.tags, source: 'import',
        stage: ({ name }) => files.stageFile({ name, filePath: files.blobPath(item) }) });
      return `library:${copy.id}`;
    }
    if (entry.type !== 'office') throw new CommandRefusal('INPUT', 'Duplicate this item in its own app.');
    const { revision } = office.item(entry.id);
    const copy = await office.request({ type: 'duplicate', id: entry.id, revision }) as OfficeItem;
    return `office:${copy.id}`;
  };
  const remove = async (key: string, caller: TrashActor) => {
    const entry = find(key);
    if (!entry.can.delete) throw new CommandRefusal('INPUT', 'Delete this item in its own app.');
    if (entry.type === 'office') {
      const { revision } = office.item(entry.id);
      await office.request({ type: 'trash', id: entry.id, revision, trashed: true });
      return;
    }
    if (entry.type === 'library') trash.move('library', [entry.id], caller);
    if (entry.type === 'page') trash.move('view', [entry.id], caller);
  };
  return { rename, duplicate, remove };
}

function takeSnapshot(folders: FileFolders, catalog: FileCatalog, tags: ReturnType<typeof bindFileTags>): FilesSnapshot {
  const listed = folders.list();
  const placed = folders.placements(listed);
  const counts = new Map<string, number>();
  const count = (id: string) => counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const folder of listed) if (folder.parentId) count(folder.parentId);
  const savedTags = tags.list();
  const items = catalog.list().flatMap(({ revision: _revision, ...entry }) => {
    const placements = placed.get(entry.key) ?? [{ folderId: null }];
    return placements.map(({ folderId, ...placement }) => {
      if (folderId) count(folderId);
      return { ...entry, ...placement, tags: entry.libraryId ? entry.tags : savedTags.get(entry.key) ?? [], folderId };
    });
  });
  return { folders: listed.map((folder) => ({ ...folder, count: counts.get(folder.id) ?? 0 })), items };
}

export function createFilesService(ports: FilesPorts) {
  const folders = createFileFolders({ db: ports.db, trash: ports.trash, transaction: ports.transaction, changed: ports.changed });
  const catalog = createFileCatalog({ db: ports.db, library: ports.library, officeItem: ports.office.find, visibility: ports.visibility, report: ports.report });
  const tags = bindFileTags(ports);
  const find = (key: string, folderId?: string | null): FileEntry => {
    const { revision: _revision, ...entry } = catalog.find(key);
    const placements = folders.placements().get(entry.key) ?? [];
    const placement = placements.find((item) => item.folderId === folderId) ?? placements[0] ?? { folderId: null };
    return { ...entry, ...placement, tags: tags.read(entry) };
  };
  const move = (keys: readonly string[], folderId: string | null, fromFolderId?: string | null) => {
    folders.place([...new Set(keys)].map((key) => catalog.find(key).key), folderId, fromFolderId);
    return { moved: keys.length, folder: folderId ? folderPath(folders.list(), folderId) || null : null };
  };
  let pending: Promise<unknown> = Promise.resolve();
  const serialize = <T>(run: () => Promise<T>) => {
    const result = pending.then(run, run);
    pending = result;
    return result;
  };
  const itemRevision = (key: string) => {
    const entry = catalog.lookup(key);
    if (!entry) return null;
    const { key: resolvedKey, id, type, name, size, mime, revision, modified, shared } = entry;
    return { key: resolvedKey, id, name, size, mime, revision, modified: type === 'library' ? modified : undefined, shared };
  };
  return {
    serialize, itemRevision, folders, snapshot: () => takeSnapshot(folders, catalog, tags), find, label: bindLabels(folders, find, tags),
    share: ports.library.share, setTags: (key: string, values: string[]) => tags.update(find(key).key, () => tags.save(find(key), values)),
    move, libraryEntry, ...bindFileEdits(ports, catalog, folders, find),
  };
}

function bindFileEdits(ports: FilesPorts, catalog: FileCatalog, folders: FileFolders, find: (key: string) => FileEntry) {
  const writes = bindItemWrites(ports, catalog.find);
  const rename = async (key: string, name: string) => {
    await writes.rename(key, name);
    ports.changed();
    return find(key);
  };
  const duplicate = async (key: string) => {
    const source = find(key);
    const copy = await writes.duplicate(key);
    if (source.folderId) folders.place([copy], source.folderId);
    ports.changed();
    return find(copy);
  };
  const remove = async (keys: readonly string[], caller: TrashActor) => {
    const result = { deleted: [] as string[], failed: [] as { key: string; message: string }[] };
    for (const key of keys) {
      try { await writes.remove(key, caller); result.deleted.push(key); }
      catch (error) { result.failed.push(fileDeleteFailure(key, error)); }
    }
    ports.changed();
    return result;
  };
  return { rename, duplicate, remove };
}

function fileDeleteFailure(key: string, error: unknown) {
  return { key, message: error instanceof Error ? error.message : 'The item could not be deleted.' };
}

function bindLabels(folders: FileFolders, find: (key: string) => FileEntry, tags: ReturnType<typeof bindFileTags>) {
  return async (target: { folderId: string } | { key: string }, value: string, add: boolean) => {
    if ('folderId' in target) return folders.label(target.folderId, value, add);
    const { key } = find(target.key);
    return tags.update(key, async () => {
      const entry = find(key);
      const current = entry.tags ?? [];
      const remaining = current.filter((tag) => tag.normalize('NFC').toLowerCase() !== value.normalize('NFC').toLowerCase());
      if (remaining.length !== current.length ? add : !add) return current;
      if (add && current.length >= 20) throw new CommandRefusal('INPUT', 'Use up to 20 labels.');
      const next = add ? [...current, value] : remaining;
      await tags.save(entry, next);
      return next;
    });
  };
}

export type FilesService = ReturnType<typeof createFilesService>;

function bindFileTags({ db, library, changed }: Pick<FilesPorts, 'db' | 'library' | 'changed'>) {
  const getTags = db.prepare('SELECT tags FROM file_tags WHERE item_key = ?');
  const allTags = db.prepare('SELECT item_key AS key, tags FROM file_tags');
  const putTags = db.prepare('INSERT INTO file_tags VALUES (?, ?) ON CONFLICT(item_key) DO UPDATE SET tags = excluded.tags');
  const pending = new Map<string, Promise<unknown>>();
  const update = <T>(key: string, run: () => Promise<T>) => {
    const queued = (pending.get(key) ?? Promise.resolve()).then(run, run);
    pending.set(key, queued);
    return queued.finally(() => { if (pending.get(key) === queued) pending.delete(key); });
  };
  return {
    update,
    list: () => new Map((allTags.all() as { key: string; tags: string }[]).map(({ key, tags }) => [key, JSON.parse(tags) as string[]])),
    read: (entry: Omit<FileEntry, 'folderId'>) => {
      if (entry.libraryId) return entry.tags;
      const row = getTags.get(entry.key) as { tags: string } | undefined;
      return row ? JSON.parse(row.tags) as string[] : [];
    },
    save: async (entry: FileEntry, tags: string[]) => {
      if (entry.libraryId) await library.tags({ id: entry.libraryId, tags });
      else putTags.run(entry.key, JSON.stringify([...new Set(tags)]));
      changed();
    },
  };
}
