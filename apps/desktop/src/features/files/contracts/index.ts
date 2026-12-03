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
export const tabKey = z.strictObject({ key: fileItemKey });
export const closeTabInput = tabKey.extend({ activeKey: fileItemKey.nullable().optional() });
export const reorderTabInput = tabKey.extend({ before: fileItemKey.nullable() });
export const filesViewInput = z.strictObject({ view: z.enum(['list', 'grid']).optional(),
  sort: z.enum(['name', 'kind', 'size', 'modified']).optional(), direction: z.enum(['asc', 'desc']).optional(),
  inspector: z.enum(['details', 'tags', 'actions', 'hidden']).optional() });
export type FilesView = { view: 'list' | 'grid'; sort: 'name' | 'kind' | 'size' | 'modified'; direction: 'asc' | 'desc'; inspector: 'details' | 'tags' | 'actions' | 'hidden' };
export const fileTags = z.array(z.string().trim().min(1).max(48)).max(20);
export const openFileInput = z.strictObject({ key: fileItemKey.optional(), folderId: parentId.optional(),
  target: z.enum(['files', 'editor', 'app', 'folder']).optional() });

export type FilePreviewKind = 'pdf' | 'image' | 'video' | 'audio' | 'text' | 'document' | 'sheet' | 'deck' | 'board' | 'page' | 'none';
/** English kind labels; the renderer translates them. */
export type FileKindLabel = 'PDF' | 'Image' | 'Video' | 'Audio' | 'Text' | 'Document' | 'Spreadsheet' | 'Presentation' | 'Design board' | 'Page' | 'File';

export type FileEntry = {
  key: string; type: FileItemType; id: string; name: string; kind: FileKindLabel; preview: FilePreviewKind;
  tags?: string[]; mime?: string; size?: number; modified?: number; folderId: string | null;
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
  tabKey.extend({ type: z.literal('preview') }),
  tabKey.extend({ type: z.literal('get') }),
  tabKey.extend({ type: z.literal('download') }),
  tabKey.extend({ type: z.literal('tags'), tags: fileTags }),
  openFileInput.extend({ type: z.literal('open') }),
  z.strictObject({ type: z.literal('tabs-list') }),
  tabKey.extend({ type: z.literal('tabs-visit') }),
  tabKey.extend({ type: z.literal('tabs-focus') }),
  closeTabInput.extend({ type: z.literal('tabs-close') }),
  reorderTabInput.extend({ type: z.literal('tabs-reorder') }),
  filesViewInput.extend({ type: z.literal('view') }),
]);
export type FilesRequest = z.input<typeof filesRequest>;
export type FilesReply<R extends FilesRequest> =
  R extends { type: 'get' } ? FileEntry :
  R extends { type: 'view' } ? FilesView :
  R extends { type: 'tabs-list' } ? { tabs: ViewerTab[]; activeKey: string | null } :
  R extends { type: 'tabs-visit' } ? FileEntry :
  R extends { type: 'download' } ? boolean :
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
  get: 'files.get', download: 'files.download', tags: 'files.tags', open: 'files.open', view: 'files.view',
  'tabs-list': 'tabs.list', 'tabs-visit': 'tabs.visit', 'tabs-focus': 'tabs.focus',
  'tabs-close': 'tabs.close', 'tabs-reorder': 'tabs.reorder',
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

export const viewerTab = z.strictObject({
  key: fileItemKey, id: z.uuid(), kind: z.string().max(32), preview: z.string().max(32),
  name: z.string().max(240), href: z.string().max(240),
});
export type ViewerTab = z.infer<typeof viewerTab>;
export const viewerContext = z.strictObject({
  tabs: z.array(viewerTab).max(50),
  active: viewerTab.extend({ page: z.number().int().positive().optional(),
    selection: z.string().max(300).optional(), officeId: z.uuid().optional() }).optional(),
});
export type ViewerContext = z.infer<typeof viewerContext>;

export function libraryFileHref(id: string) {
  return `#/files/${id}`;
}

/** Legacy Library links, the PDF workspace and Office deep links share one viewer. */
export function viewerRoute(hash: string) {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  const [route, id, extra] = path.split('/');
  if (extra !== undefined) return;
  if (route === 'office-docs' || route === 'office-sheets') {
    const officeId = z.uuid().safeParse(new URLSearchParams(query).get('id')).data;
    return officeId ? { key: `office:${officeId}`, id: officeId, home: '#/' + route } : undefined;
  }
  if (route && ['files', 'pdfs', 'library', 'library-media', 'library-documents', 'sheets'].includes(route)) {
    const libraryId = z.uuid().safeParse(id).data;
    return libraryId ? { key: `library:${libraryId}`, id: libraryId, home: '#/' + route } : undefined;
  }
}
