import type { DatabaseSync } from 'node:sqlite';
import type { Library } from '@difm/library';
import type { FileEntry, FileFolder, FilesSnapshot } from '../contracts/index.ts';
import type { OfficeCommand, OfficeItem } from '../../../contracts/office.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../../../main/commands/service.ts';
import type { LibraryFileStore } from '../../../main/library/files.ts';
import { createFileCatalog, libraryEntry, type CatalogVisibility } from './catalog.ts';
import { createFileFolders, type FileFolderTrash } from './folders.ts';

export type OfficePort = {
  request: (command: OfficeCommand) => Promise<unknown>;
  item: (id: string) => OfficeItem;
};
export type FilesPorts = {
  db: DatabaseSync; library: Library; files: LibraryFileStore; trash: FileFolderTrash; visibility: CatalogVisibility; registry: DesktopRegistry;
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

function bindItemWrites({ library, files, trash, registry, office }: FilesPorts, find: (key: string) => Omit<FileEntry, 'folderId'>) {
  const rename = async (key: string, name: string) => {
    const entry = find(key);
    if (!entry.can.rename) throw new Error('Rename this item in its own app.');
    if (entry.type === 'library') return library.rename({ id: entry.id, name });
    if (entry.type === 'office') {
      const { revision } = office.item(entry.id);
      return office.request({ type: 'rename', id: entry.id, revision, title: name.slice(0, 120) });
    }
    if (entry.type === 'board') return registry.invoke('design.board.rename', { id: entry.id, title: name.slice(0, 120) }, userCall());
    const deck = await registry.invoke('deck.get', { id: entry.id }, userCall()) as { revision: number };
    return registry.invoke('deck.rename', { id: entry.id, revision: deck.revision, title: name.slice(0, 120) }, userCall());
  };
  const duplicate = async (key: string): Promise<string> => {
    const entry = find(key);
    if (entry.type === 'library') {
      const item = library.get({ id: entry.id });
      if (!item) throw new Error('This item is unavailable.');
      const copy = await library.save({ name: copyName(item.name), tags: item.tags, source: 'import',
        stage: ({ name }) => files.stageFile({ name, filePath: files.blobPath(item) }) });
      return `library:${copy.id}`;
    }
    if (entry.type !== 'office') throw new Error('Duplicate this item in its own app.');
    const { revision } = office.item(entry.id);
    const copy = await office.request({ type: 'duplicate', id: entry.id, revision }) as OfficeItem;
    return `office:${copy.id}`;
  };
  const remove = async (key: string, caller: CommandCaller) => {
    const entry = find(key);
    if (!entry.can.delete) throw new Error('Delete this item in its own app.');
    if (entry.type === 'office') {
      const { revision } = office.item(entry.id);
      await office.request({ type: 'trash', id: entry.id, revision, trashed: true });
      return;
    }
    const collection = { library: 'library', board: 'designBoard', page: 'view' }[entry.type as 'library' | 'board' | 'page'];
    trash.move(collection, [entry.id], caller);
  };
  return { rename, duplicate, remove };
}

export function createFilesService(ports: FilesPorts) {
  const folders = createFileFolders({ db: ports.db, trash: ports.trash, changed: ports.changed });
  const catalog = createFileCatalog({ db: ports.db, library: ports.library, officeItem: ports.office.item, visibility: ports.visibility });
  const tags = bindFileTags(ports);
  const snapshot = (): FilesSnapshot => {
    const placed = folders.placements();
    const items = catalog.list().map((entry) => ({ ...entry, folderId: placed.get(entry.key) ?? null }));
    return { folders: folders.list(), items };
  };
  const find = (key: string): FileEntry => {
    const entry = catalog.find(key);
    return { ...entry, tags: tags.read(entry), folderId: folders.placements().get(entry.key) ?? null };
  };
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
  const remove = async (keys: readonly string[], caller: CommandCaller) => {
    const result = { deleted: [] as string[], failed: [] as { key: string; message: string }[] };
    for (const key of keys) {
      try { await writes.remove(key, caller); result.deleted.push(key); }
      catch (error) { result.failed.push({ key, message: error instanceof Error ? error.message : 'The item could not be deleted.' }); }
    }
    ports.changed();
    return result;
  };
  const move = (keys: readonly string[], folderId: string | null) => {
    const known = new Set(catalog.list().map((entry) => entry.key));
    const missing = keys.find((key) => !known.has(key));
    if (missing) throw new Error(`This item is unavailable: ${missing}`);
    folders.place(keys, folderId);
    return { moved: keys.length, folder: folderId ? folderPath(folders.list(), folderId) || null : null };
  };
  return { folders, snapshot, find, share: ports.library.share, setTags: (key: string, values: string[]) => tags.save(find(key), values), rename, duplicate, remove, move, libraryEntry };
}

export type FilesService = ReturnType<typeof createFilesService>;

function bindFileTags({ db, library, changed }: Pick<FilesPorts, 'db' | 'library' | 'changed'>) {
  db.exec('CREATE TABLE IF NOT EXISTS file_tags (item_key TEXT PRIMARY KEY, tags TEXT NOT NULL) STRICT');
  const getTags = db.prepare('SELECT tags FROM file_tags WHERE item_key = ?');
  const putTags = db.prepare('INSERT INTO file_tags VALUES (?, ?) ON CONFLICT(item_key) DO UPDATE SET tags = excluded.tags');
  return {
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
