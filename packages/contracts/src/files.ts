import { z } from 'zod';
import type { LibraryImport } from './library.ts';
import { fileDetailsTabs, viewerSheetSizing } from './documents-pdf.ts';
import { QueryParams } from './query-params.ts';

/** The Folders workspace: folders over every kind of saved item (Library, Docs, Sheets, Slides, Design, pages). */
export const FILES_CHANNELS = { request: 'difm:files:request', drop: 'difm:files:drop', changed: 'difm:files:changed' } as const;
export const FILES_PANEL_ID = 'folders';

/** First item of the Files group, directly under the Tasks section. */
export const filesPanel = {
  id: FILES_PANEL_ID, description: 'Folders for all your files, docs, sheets, slides and pages.',
  render: { title: 'Folders', summary: '' },
  nav: { label: 'Folders', group: 'Files' as const, order: 5, icon: '<path d="M2 5.5A1.5 1.5 0 0 1 3.5 4H7l1.5 1.5h6A1.5 1.5 0 0 1 16 7v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 2 13.5z"/>' },
};

export const fileItemTypes = ['library', 'office', 'deck', 'page'] as const;
export type FileItemType = typeof fileItemTypes[number];
/** `<type>:<record id>`, for example `library:<uuid>`. */
export const fileItemKey = z.string().regex(/^(library|office|deck|page):[0-9a-f-]{36}$/u).meta({ examples: ['library:00000000-0000-4000-8000-000000000001'] });
export const folderColors = ['gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export const folderName = z.string().trim().min(1).max(120).refine((value) => !/[/\\]/u.test(value), 'Folder names cannot contain slashes.');
const folderId = z.uuid();
/** Null is the Folders root. */
const parentId = folderId.nullable();
export const itemKeyInput = z.strictObject({ key: fileItemKey });
const folderSortColumn = z.enum(['name', 'count', 'labels', 'kind', 'modified']);
/** Older file tabs close when more files are opened. */
export const maxOpenFiles = 30;
export const filesViewInput = z.strictObject({
  layout: z.enum(['auto', 'list', 'grid']).optional(),
  sort: folderSortColumn.optional(), direction: z.enum(['asc', 'desc']).optional(),
  inspector: z.enum([...fileDetailsTabs, 'hidden']).optional().describe('Expand the non-PDF Viewer bottom sheet to Details, Labels (tags), or Actions, or collapse it with hidden.'),
  sheetHeight: z.number().int().min(viewerSheetSizing.min).max(viewerSheetSizing.max).optional()
    .describe('Remember the non-PDF Viewer sheet height as a percentage.'),
  panel: z.enum(['library', 'media', 'hidden']).optional(),
  openFiles: z.array(fileItemKey).max(maxOpenFiles).optional()
    .describe('File tabs open beside Folders and Add, in order. Leave a key out to close its tab; closing never deletes the file.'),
});
export type FilesView = Required<z.output<typeof filesViewInput>>;
export const fileLabel = z.string().trim().min(1).max(48);
export const fileTags = z.array(fileLabel).max(20);
export const labelTarget = z.union([z.strictObject({ folderId }), itemKeyInput]);
export const labelInput = z.strictObject({ target: labelTarget, label: fileLabel });
export const itemPlacementInput = z.strictObject({ keys: z.array(fileItemKey).min(1).max(500), folderId });
export const searchInput = z.strictObject({
  query: z.string().trim().max(240).optional(), label: fileLabel.optional(), folderId: parentId.optional(),
  everywhere: z.boolean().optional(), includeLoose: z.boolean().optional(),
});
export const openFileInput = z.strictObject({ key: fileItemKey.optional(), folderId: parentId.optional(),
  target: z.enum(['files', 'editor', 'app', 'folder', 'viewer', 'add', 'all']).optional() });
export const getFileInput = itemKeyInput.extend({ folderId: parentId.optional() });
export const backInput = z.strictObject({ folderId: parentId.optional(), key: fileItemKey.optional(),
  fromViewer: z.boolean().optional().describe('Go back to the preceding workspace page, using the folder as the fallback.'),
  fallback: z.literal('pdfs').optional().describe('Use the PDFs list if no preceding workspace page is available.'),
});

export type FilePreviewKind = 'pdf' | 'image' | 'video' | 'audio' | 'text' | 'document' | 'sheet' | 'deck' | 'page' | 'none';
/** English kind labels; the renderer translates them. */
export type FileKindLabel = 'PDF' | 'Image' | 'Video' | 'Audio' | 'Text' | 'Document' | 'Spreadsheet' | 'Presentation' | 'Page' | 'File';

export type FileEntry = {
  key: string; type: FileItemType; id: string; name: string; kind: FileKindLabel; preview: FilePreviewKind;
  tags?: string[]; shared?: boolean; mime?: string; size?: number; modified?: number; folderId: string | null; placed?: number;
  /** Where "Open" goes: the item's own editor. */
  href: string;
  /** Where "Reveal in its app" goes: the item's list page. */
  app: string;
  /** The Library item behind this entry, for previews. */
  libraryId?: string;
  /** Office item id for a Library DOCX/XLSX/CSV, which opens in Docs or Sheets. */
  office?: boolean;
  /** Item operations this entry supports. */
  can: { rename: boolean; duplicate: boolean; delete: boolean };
};

export type FileFolder = { id: string; name: string; parentId: string | null; color?: string; created: number; updated: number; tags?: string[]; count?: number };
export type FilesSnapshot = { folders: FileFolder[]; items: FileEntry[] };

export const filesRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('snapshot') }),
  z.strictObject({ type: z.literal('folder-create'), name: folderName, parentId: parentId.optional(), color: z.enum(folderColors).optional() }),
  z.strictObject({ type: z.literal('folder-rename'), id: folderId, name: folderName }),
  z.strictObject({ type: z.literal('folder-color'), id: folderId, color: z.enum(folderColors).nullable() }),
  z.strictObject({ type: z.literal('folder-move'), id: folderId, parentId }),
  z.strictObject({ type: z.literal('folder-delete'), ids: z.array(folderId).min(1).max(200) }),
  z.strictObject({ type: z.literal('move'), keys: z.array(fileItemKey).min(1).max(500), folderId: parentId, fromFolderId: parentId.optional() }),
  itemPlacementInput.extend({ type: z.literal('item-add') }),
  itemPlacementInput.extend({ type: z.literal('item-remove') }),
  labelInput.extend({ type: z.literal('label-add') }),
  labelInput.extend({ type: z.literal('label-remove') }),
  searchInput.extend({ type: z.literal('search') }),
  backInput.extend({ type: z.literal('back') }),
  z.strictObject({ type: z.literal('rename'), key: fileItemKey, name: z.string().trim().min(1).max(200) }),
  z.strictObject({ type: z.literal('duplicate'), key: fileItemKey }),
  z.strictObject({ type: z.literal('delete'), keys: z.array(fileItemKey).min(1).max(200) }),
  itemKeyInput.extend({ type: z.literal('preview') }),
  getFileInput.extend({ type: z.literal('get') }),
  itemKeyInput.extend({ type: z.literal('download') }),
  itemKeyInput.extend({ type: z.literal('tags'), tags: fileTags }),
  itemKeyInput.extend({ type: z.literal('share'), shared: z.boolean() }),
  openFileInput.extend({ type: z.literal('open') }),
  filesViewInput.extend({ type: z.literal('view') }),
]);
export type FilesRequest = z.input<typeof filesRequest>;
export type FilesReply<R extends FilesRequest> =
  R extends { type: 'get' } ? FileEntry :
  R extends { type: 'view' } ? FilesView :
  R extends { type: 'search' } ? FilesSnapshot :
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
  'item-add': 'files.item.add', 'item-remove': 'files.item.remove', 'label-add': 'files.label.add',
  'label-remove': 'files.label.remove', search: 'files.search', back: 'files.back',
} as const satisfies Record<FilesRequest['type'], string>;

export function filesHash({ folder, item, viewer, add }: { folder?: string | null; item?: string; viewer?: boolean; add?: boolean } = {}) {
  const query = new QueryParams();
  if (folder) query.set('folder', folder);
  if (item) query.set('item', item);
  if (viewer) query.set('tab', 'viewer');
  else if (add) query.set('tab', 'add');
  const text = query.toString();
  return `#/${FILES_PANEL_ID}${text ? `?${text}` : ''}`;
}

export function filesRoute(hash: string) {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  if (path !== FILES_PANEL_ID && path !== 'files') return;
  const params = new QueryParams(query);
  return { folder: folderId.safeParse(params.get('folder')).data ?? null,
    item: fileItemKey.safeParse(params.get('item')).data, viewer: params.get('tab') === 'viewer', add: params.get('tab') === 'add' };
}

export const viewerItem = z.strictObject({
  key: fileItemKey, id: z.uuid(), kind: z.string().max(32), preview: z.string().max(32),
  name: z.string().max(240), href: z.string().max(240),
});
export const viewerContext = z.strictObject({
  folderId: parentId,
  active: viewerItem.extend({ page: z.number().int().positive().optional(),
    selection: z.string().max(300).optional(), focusedFieldId: z.string().max(100).optional(), officeId: z.uuid().optional() }).optional(),
});
export type ViewerContext = z.infer<typeof viewerContext>;

export function libraryFileHref(id: string) {
  return `#/${FILES_PANEL_ID}/${id}`;
}

const libraryRoutes = new Set(['folders', 'files', 'pdfs', 'library', 'library-media', 'library-documents', 'sheets']);
const workspaceFiles: Readonly<Record<string, FileItemType>> = { slides: 'deck' };

type ViewerRoute = { key: string; id: string; home: string; type: FileItemType; sign?: boolean };

function officeViewerRoute(route: string, query?: string): ViewerRoute | undefined {
  const id = z.uuid().safeParse(new QueryParams(query).get('id')).data;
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

/** File links converge on one viewer, including legacy Library and Office URLs. */
export function viewerRoute(hash: string): ViewerRoute | undefined {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  const place = filesRoute(hash);
  if (place?.viewer && place.item) {
    const [type, id] = place.item.split(':') as [FileItemType, string];
    return { key: place.item, id, type, home: filesHash({ folder: place.folder }) };
  }
  if (/^office-(docs|sheets)$/u.test(path)) return officeViewerRoute(path, query);
  return libraryViewerRoute(path) ?? workspaceFileRoute(path);
}

/** Recognize text source and configuration files that the Library stores as generic bytes. */
export function isSourceText(name: string) {
  return /\.(?:md|markdown|log|js|mjs|cjs|ts|jsx|tsx|py|rb|rs|go|java|kt|swift|c|cc|cpp|h|css|scss|sh|bash|sql|ya?ml|toml|ini|xml|jsonl)$/iu.test(name);
}

// The host's browser File upload is a transport concern, not part of the viewer DTOs.
export interface FilesBridge<Upload> {
  drop: (input: { files: Upload[]; folderId: string | null }) => Promise<LibraryImport>;
  request: <R extends FilesRequest>(input: R) => Promise<FilesReply<R>>;
  onChanged: (input: { listener: () => void }) => () => void;
}
