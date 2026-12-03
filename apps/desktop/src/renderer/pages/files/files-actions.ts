import type { FileEntry, FilesSnapshot } from '../../../contracts/files.ts';
import { filesHash } from '../../../contracts/files.ts';
import { officeHref } from '../../../contracts/office.ts';
import { folderOf, isFolderRow, uniqueName } from './files-model.ts';
import type { FilesPorts, useFileAction } from './use-files.ts';

type Translate = (key: string, values?: Record<string, string | number>) => string;
type Ports = { ports: FilesPorts; snapshot?: FilesSnapshot; action: ReturnType<typeof useFileAction>; t: Translate };

export function split(ids: Iterable<string>) {
  const list = [...ids];
  return { folders: list.filter(isFolderRow).map(folderOf), keys: list.filter((id) => !isFolderRow(id)) };
}

/** "Open" goes to the item's own editor; a Library DOCX/XLSX/CSV opens in Docs or Sheets. */
export async function openEntry(ports: FilesPorts, entry: FileEntry) {
  if (entry.office && ports.views && entry.libraryId) {
    const office = await ports.views.request({ type: 'office', command: { type: 'library', id: entry.libraryId } });
    location.hash = officeHref(office);
    return;
  }
  location.hash = entry.href;
}

export function bindFileActions({ ports, snapshot, action, t }: Ports) {
  const { files } = ports;
  const moveTo = (ids: Iterable<string>, folderId: string | null) => action.run(async () => {
    const { folders, keys } = split(ids);
    for (const id of folders) if (id !== folderId) await files.request({ type: 'folder-move', id, parentId: folderId });
    if (keys.length) await files.request({ type: 'move', keys, folderId });
    const count = folders.length + keys.length;
    return count === 1 ? t('Moved 1 item.') : t('Moved {count} items.', { count });
  });
  const remove = (ids: Iterable<string>) => action.run(async () => {
    const { folders, keys } = split(ids);
    if (folders.length) await files.request({ type: 'folder-delete', ids: folders });
    const result = keys.length ? await files.request({ type: 'delete', keys }) : { deleted: [], failed: [] };
    if (result.failed.length) throw new Error(result.failed[0]!.message);
    const count = folders.length + result.deleted.length;
    return count === 1 ? t('Moved 1 item to Trash.') : t('Moved {count} items to Trash.', { count });
  });
  const newFolder = async (parentId: string | null) => {
    const name = uniqueName(snapshot?.folders ?? [], parentId, t('untitled folder'));
    return files.request({ type: 'folder-create', name, parentId });
  };
  const rename = (id: string, name: string) => action.run(async () => {
    if (isFolderRow(id)) await files.request({ type: 'folder-rename', id: folderOf(id), name });
    else await files.request({ type: 'rename', key: id, name });
  });
  const duplicate = (key: string) => action.run(async () => { await files.request({ type: 'duplicate', key }); return t('Duplicated.'); });
  const upload = (list: File[], folderId: string | null) => action.run(async () => {
    const result = await ports.library.drop({ files: list.slice(0, 20) });
    const keys = (result.ids ?? []).map((id) => `library:${id}`);
    if (keys.length && folderId) await files.request({ type: 'move', keys, folderId });
    if (result.failed.length) throw new Error(result.failed[0]!.message);
    return result.imported === 1 ? t('Added 1 file.') : t('Added {count} files.', { count: result.imported });
  });
  const reveal = (entry: FileEntry) => { location.hash = entry.app; };
  const showInFiles = (entry: FileEntry) => { location.hash = filesHash({ folder: entry.folderId, item: entry.key }); };
  return { moveTo, remove, newFolder, rename, duplicate, upload, reveal, showInFiles, open: (entry: FileEntry) => action.run(() => openEntry(ports, entry)) };
}

export type FileActions = ReturnType<typeof bindFileActions>;
