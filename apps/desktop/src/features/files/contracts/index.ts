import { z } from 'zod';
import type { LibraryImport } from '../../../contracts/library.ts';

/** The Files page: app folders over every kind of saved item (Library, Docs, Sheets, Slides, Design, pages). */
export const FILES_CHANNELS = { request: 'difm:files:request', drop: 'difm:files:drop', changed: 'difm:files:changed' } as const;
export const FILES_PANEL_ID = 'files';

/** First item of the Files group, directly under the Tasks section. */
export const filesPanel = {
  id: FILES_PANEL_ID, description: 'Folders for all your files, docs, sheets, slides and designs.',
  render: { title: 'Files', summary: 'Folders for everything you keep.' },
  nav: { label: 'Files', group: 'Files' as const, order: 5, icon: '<path d="M2 5.5A1.5 1.5 0 0 1 3.5 4H7l1.5 1.5h6A1.5 1.5 0 0 1 16 7v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 2 13.5z"/>' },
};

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
  target: z.enum(['files', 'editor', 'app', 'folder', 'all']).optional() });

export type FilePreviewKind = 'pdf' | 'image' | 'video' | 'audio' | 'text' | 'document' | 'sheet' | 'deck' | 'board' | 'page' | 'none';
/** English kind labels; the renderer translates them. */
export type FileKindLabel = 'PDF' | 'Image' | 'Video' | 'Audio' | 'Text' | 'Document' | 'Spreadsheet' | 'Presentation' | 'Design board' | 'Page' | 'File';

export type FileEntry = {
  key: string; type: FileItemType; id: string; name: string; kind: FileKindLabel; preview: FilePreviewKind;
  tags?: string[]; shared?: boolean; mime?: string; size?: number; modified?: number; folderId: string | null;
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
  tabKey.extend({ type: z.literal('share'), shared: z.boolean() }),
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
  R extends { type: 'get' | 'tabs-visit' } ? FileEntry :
  R extends { type: 'view' } ? FilesView :
  R extends { type: 'tabs-list' } ? { tabs: ViewerTab[]; activeKey: string | null } :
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
  get: 'files.get', download: 'files.download', tags: 'files.tags', share: 'files.share', open: 'files.open', view: 'files.view',
  'tabs-list': 'tabs.list', 'tabs-visit': 'tabs.visit', 'tabs-focus': 'tabs.focus',
  'tabs-close': 'tabs.close', 'tabs-reorder': 'tabs.reorder',
} as const satisfies Record<FilesRequest['type'], string>;

export interface FilesBridge {
  drop: (input: { files: File[]; folderId: string | null }) => Promise<LibraryImport>;
  request: <R extends FilesRequest>(input: R) => Promise<FilesReply<R>>;
  onChanged: (input: { listener: () => void }) => () => void;
}

/** `#/files?folder=<id>&item=<key>`; both are optional. */
export function filesHash({ folder, item, all }: { folder?: string | null; item?: string; all?: boolean } = {}) {
  const query = new URLSearchParams();
  if (folder) query.set('folder', folder);
  if (item) query.set('item', item);
  if (all) query.set('all', '1');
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
  selectedFiles: z.array(fileItemKey).max(50).optional(),
  selectedFolders: z.array(z.uuid()).max(50).optional(),
  active: viewerTab.extend({ page: z.number().int().positive().optional(),
    selection: z.string().max(300).optional(), focusedFieldId: z.string().max(100).optional(), officeId: z.uuid().optional() }).optional(),
});
export type ViewerContext = z.infer<typeof viewerContext>;

export function libraryFileHref(id: string) {
  return `#/files/${id}`;
}

const libraryRoutes = new Set(['files', 'pdfs', 'library', 'library-media', 'library-documents', 'sheets']);
const workspaceFiles: Readonly<Record<string, FileItemType>> = { slides: 'deck', design: 'board' };

type ViewerRoute = { key: string; id: string; home: string; type: FileItemType; sign?: boolean };

function officeViewerRoute(route: string, query?: string): ViewerRoute | undefined {
  const id = z.uuid().safeParse(new URLSearchParams(query).get('id')).data;
  return id ? { key: `office:${id}`, id, home: '#/' + route, type: 'office' } : undefined;
}

function libraryViewerRoute(path: string): ViewerRoute | undefined {
  const [route = '', candidate, extra, trailing] = path.split('/');
  const sign = route === 'pdfs' && extra === 'sign';
  if (!libraryRoutes.has(route) || trailing !== undefined || (extra !== undefined && !sign)) return;
  const id = z.uuid().safeParse(candidate).data;
  return id ? { key: `library:${id}`, id, home: '#/' + route, type: 'library', sign } : undefined;
}

function workspaceFileRoute(path: string): ViewerRoute | undefined {
  if (path.startsWith('view-')) {
    const id = z.uuid().safeParse(path.slice(5)).data;
    return id ? { key: `page:${id}`, id, home: '#/custom', type: 'page' } : undefined;
  }
  const [route = '', candidate, extra] = path.split('/');
  const type = workspaceFiles[route];
  if (!type || extra !== undefined) return;
  const id = z.uuid().safeParse(candidate).data;
  return id ? { key: `${type}:${id}`, id, home: '#/' + route, type } : undefined;
}

/** File links converge on one viewer tab, including legacy Library and Office URLs. */
export function viewerRoute(hash: string): ViewerRoute | undefined {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  if (/^office-(docs|sheets)$/u.test(path)) return officeViewerRoute(path, query);
  return libraryViewerRoute(path) ?? workspaceFileRoute(path);
}

/** Recognize text source and configuration files that the Library stores as generic bytes. */
export function isSourceText(name: string) {
  return /\.(?:md|markdown|log|js|mjs|cjs|ts|jsx|tsx|py|rb|rs|go|java|kt|swift|c|cc|cpp|h|css|scss|sh|bash|sql|ya?ml|toml|ini|xml|jsonl)$/iu.test(name);
}
