import type { DragEvent } from 'react';
import { z } from 'zod';
import { fileItemKey, type FilesBridge } from '../contracts/index.ts';
import type { Row } from './files-model.ts';

const mime = 'application/x-difm-folder-reference';
const draggedRow = z.discriminatedUnion('type', [
  z.object({ type: z.literal('folder'), id: z.uuid() }),
  z.object({ type: z.literal('item'), key: fileItemKey, from: z.uuid() }),
]);

export function startFolderDrag(event: DragEvent, row: Row) {
  const data = row.type === 'folder' ? { type: 'folder', id: row.folder.id }
    : { type: 'item', key: row.entry.key, from: row.entry.folderId };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData(mime, JSON.stringify(data));
}

export function acceptFolderDrop(event: DragEvent) {
  if (!event.dataTransfer.types.includes(mime) && !event.dataTransfer.types.includes('Files')) return false;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = event.dataTransfer.types.includes('Files') ? 'copy' : 'move';
  return true;
}

export async function dropIntoFolder(event: DragEvent, files: FilesBridge, folderId: string | null) {
  if (!acceptFolderDrop(event)) return;
  const uploads = Array.from(event.dataTransfer.files);
  if (uploads.length) return uploadToFolder(files, uploads, folderId);
  const raw = event.dataTransfer.getData(mime);
  if (!raw) return;
  const data = draggedRow.parse(JSON.parse(raw));
  if (data.type === 'folder') {
    if (data.id === folderId) return;
    await files.request({ type: 'folder-move', id: data.id, parentId: folderId });
  } else {
    if (!folderId || folderId === data.from) return;
    await files.request({ type: 'move', keys: [data.key], fromFolderId: data.from, folderId });
  }
  return 'Moved 1 item.';
}

export async function uploadToFolder(files: FilesBridge, uploads: File[], folderId: string | null) {
  const result = await files.drop({ files: uploads, folderId });
  if (result.failed.length) throw new Error(result.failed.map(({ message }) => message).join(' '));
  if (!folderId) {
    const id = result.ids?.length === 1 ? result.ids[0] : undefined;
    if (id) await files.request({ type: 'open', key: 'library:' + id, folderId });
    else return 'Files imported to Library.';
  }
  return 'Upload complete.';
}
