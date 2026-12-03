import { z } from 'zod';

/** The Files page: app folders over every kind of saved item (Library, Docs, Sheets, Slides, Design, pages). */
export const FILES_CHANNELS = { request: 'difm:files:request', changed: 'difm:files:changed' } as const;
export const FILES_PANEL_ID = 'files';

export const fileItemTypes = ['library', 'office', 'deck', 'board', 'page'] as const;
export type FileItemType = typeof fileItemTypes[number];
/** `<type>:<record id>`, for example `library:<uuid>`. */
export const fileItemKey = z.string().regex(/^(library|office|deck|board|page):[0-9a-f-]{36}$/u);
export const folderColors = ['gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export const folderName = z.string().trim().min(1).max(120).refine((value) => !/[/\\]/u.test(value), 'Folder names cannot contain slashes.');
const folderId = z.uuid();
/** Null is the top level ("Files"). */
const parentId = folderId.nullable();

export type FilePreviewKind = 'pdf' | 'image' | 'video' | 'audio' | 'text' | 'document' | 'sheet' | 'deck' | 'board' | 'page' | 'none';
/** English kind labels; the renderer translates them. */
export type FileKindLabel = 'PDF' | 'Image' | 'Video' | 'Audio' | 'Text' | 'Document' | 'Spreadsheet' | 'Presentation' | 'Design board' | 'Page' | 'File';

export type FileEntry = {
  key: string; type: FileItemType; id: string; name: string; kind: FileKindLabel; preview: FilePreviewKind;
  mime?: string; size?: number; modified?: number; folderId: string | null;
  /** Where "Open" goes: the item's own editor. */
  href: string;
  /** Where "Reveal in its app" goes: the item's list page. */
  app: string;
  /** The Library item behind this entry, for previews. */
  libraryId?: string;
  /** Office item id for a Library DOCX/XLSX/CSV, which opens in Docs or Sheets. */
  office?: boolean;
  cover?: string;
  /** Item operations this entry supports. */
  can: { rename: boolean; duplicate: boolean; delete: boolean };
};

export type FileFolder = { id: string; name: string; parentId: string | null; color?: string; created: number; updated: number };
export type FilesSnapshot = { folders: FileFolder[]; items: FileEntry[] };

export const filesRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('snapshot') }),
  z.strictObject({ type: z.literal('folder-create'), name: folderName, parentId: parentId.optional(), color: z.enum(folderColors).optional() }),
  z.strictObject({ type: z.literal('folder-rename'), id: folderId, name: folderName }),
  z.strictObject({ type: z.literal('folder-color'), id: folderId, color: z.enum(folderColors).nullable() }),
  z.strictObject({ type: z.literal('folder-move'), id: folderId, parentId }),
  z.strictObject({ type: z.literal('folder-delete'), ids: z.array(folderId).min(1).max(200) }),
  z.strictObject({ type: z.literal('move'), keys: z.array(fileItemKey).min(1).max(500), folderId: parentId }),
  z.strictObject({ type: z.literal('rename'), key: fileItemKey, name: z.string().trim().min(1).max(200) }),
  z.strictObject({ type: z.literal('duplicate'), key: fileItemKey }),
  z.strictObject({ type: z.literal('delete'), keys: z.array(fileItemKey).min(1).max(200) }),
  z.strictObject({ type: z.literal('preview'), key: fileItemKey }),
]);
export type FilesRequest = z.input<typeof filesRequest>;
export type FilesReply<R extends FilesRequest> =
  R extends { type: 'snapshot' } ? FilesSnapshot :
  R extends { type: 'folder-create' } ? FileFolder :
  R extends { type: 'duplicate' } ? FileEntry :
  R extends { type: 'delete' } ? { deleted: string[]; failed: { key: string; message: string }[] } :
  R extends { type: 'preview' } ? { bytes?: Uint8Array } :
  unknown;

/** Each request type maps to a command id. */
export const filesCommandIds = {
  snapshot: 'files.snapshot', 'folder-create': 'files.folder.create', 'folder-rename': 'files.folder.rename',
  'folder-color': 'files.folder.color', 'folder-move': 'files.folder.move', 'folder-delete': 'files.folder.delete',
  move: 'files.move', rename: 'files.rename', duplicate: 'files.duplicate', delete: 'files.delete', preview: 'files.preview',
} as const satisfies Record<FilesRequest['type'], string>;

export interface FilesBridge {
  request: <R extends FilesRequest>(input: R) => Promise<FilesReply<R>>;
  onChanged: (input: { listener: () => void }) => () => void;
}

/** `#/files?folder=<id>&item=<key>`; both are optional. */
export function filesHash({ folder, item }: { folder?: string | null; item?: string } = {}) {
  const query = new URLSearchParams();
  if (folder) query.set('folder', folder);
  if (item) query.set('item', item);
  const text = query.toString();
  return `#/${FILES_PANEL_ID}${text ? `?${text}` : ''}`;
}
