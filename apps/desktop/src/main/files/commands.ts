import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
  FILES_CHANNELS, fileItemKey, filesCommandIds, filesHash, filesRequest, folderColors, folderName, type FileEntry, type FileFolder,
} from '../../contracts/files.ts';
import { officeHref, type OfficeItem } from '../../contracts/office.ts';
import { emptyInput, registerAction, registerNativeAction } from '../commands/actions.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { uniqueFolderName } from './folders.ts';
import { bindContentReader, locateFiles } from './search.ts';
import { folderPath, type FilesService, type OfficePort } from './service.ts';

const id = z.uuid();
const parent = id.nullable();
const keys = z.array(fileItemKey).min(1).max(500);
const path = z.string().trim().min(1).max(400).describe('Folder path such as "Work/Receipts". Missing folders are created.');
const agentDestructive = (_: unknown, caller: CommandCaller) => caller.actor === 'agent' ? 'destructive' as const : 'local-reversible' as const;

export type FilesCommandPorts = {
  registry: DesktopRegistry; service: FilesService; office: OfficePort; navigate: (page: string) => void;
  read: ReturnType<typeof bindContentReader>; preview: (key: string) => Promise<{ bytes?: Uint8Array }>;
};

/** Finds or creates each folder along a "/"-separated path and returns the last one. */
export function ensureFolderPath(service: FilesService, value: string, root: string | null = null) {
  let parentId = root;
  let created = false;
  for (const segment of value.split('/').map((part) => part.trim()).filter(Boolean)) {
    const name = folderName.parse(segment);
    const existing = service.folders.list().find((folder) => folder.parentId === parentId && folder.name.toLowerCase() === name.toLowerCase());
    const folder = existing ?? service.folders.create({ name, parentId });
    created ||= !existing;
    parentId = folder.id;
  }
  if (!parentId) throw new Error('Name a folder.');
  return { id: parentId, created };
}

function compact(entry: FileEntry, folders: readonly FileFolder[]) {
  return {
    key: entry.key, name: entry.name, kind: entry.kind, folder: folderPath(folders, entry.folderId) || null,
    ...(entry.size === undefined ? {} : { size: entry.size }),
    ...(entry.modified ? { modified: new Date(entry.modified).toISOString() } : {}),
  };
}

const listInput = z.strictObject({
  folderId: parent.optional().describe('Folder to list; null or omitted lists the top level.'),
  path: z.string().trim().max(400).optional(), query: z.string().trim().max(240).optional(),
  everywhere: z.boolean().optional().describe('Search all folders. Defaults to true when query is set and no folder is named.'),
  offset: z.number().int().min(0).max(100_000).optional(),
});

function resolveFolder(service: FilesService, input: { folderId?: string | null; path?: string }) {
  if (input.folderId) return service.folders.folder(input.folderId).id;
  if (!input.path) return null;
  const folders = service.folders.list();
  const found = folders.find((folder) => folderPath(folders, folder.id).toLowerCase() === input.path!.replace(/^\/+|\/+$/gu, '').toLowerCase());
  if (!found) throw new Error('This folder is unavailable.');
  return found.id;
}

function listFiles(service: FilesService, input: z.output<typeof listInput>) {
  const { folders, items } = service.snapshot();
  const folderId = resolveFolder(service, input);
  const everywhere = input.everywhere ?? Boolean(input.query && !input.folderId && !input.path);
  const query = input.query?.toLowerCase();
  const inScope = (entry: FileEntry) => everywhere || entry.folderId === folderId;
  const matching = items.filter((entry) => inScope(entry) && (!query || entry.name.toLowerCase().includes(query)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const offset = input.offset ?? 0;
  const children = everywhere && query ? folders.filter((folder) => folder.name.toLowerCase().includes(query)) : folders.filter((folder) => folder.parentId === folderId);
  return {
    folder: folderId ? { id: folderId, path: folderPath(folders, folderId) } : null,
    folders: children.map((folder) => ({ id: folder.id, path: folderPath(folders, folder.id), items: items.filter((entry) => entry.folderId === folder.id).length })),
    items: matching.slice(offset, offset + 100).map((entry) => compact(entry, folders)),
    total: matching.length, nextOffset: matching.length > offset + 100 ? offset + 100 : null,
    unfiled: items.filter((entry) => entry.folderId === null).length,
  };
}

function registerFolderCommands({ registry, service }: FilesCommandPorts) {
  registerAction(registry, { id: 'files.folder.create', risk: 'local-reversible', description: 'Create a folder on the Files page. Give a name (and optional parentId) or a path such as "Work/Receipts"; an existing folder with that name is reused.',
    input: z.strictObject({ name: folderName.optional(), path: path.optional(), parentId: parent.optional(), color: z.enum(folderColors).optional() }),
    apply: ({ name, path: value, parentId = null, color }, caller) => {
      if (!name && !value) throw new Error('Name a folder.');
      if (caller.actor === 'user' && name) {
        const siblings = service.folders.list().filter((folder) => folder.parentId === parentId);
        return service.folders.create({ name: uniqueFolderName(siblings, name), parentId, color });
      }
      const folder = ensureFolderPath(service, value ?? name!, parentId);
      return { ...service.folders.folder(folder.id), path: folderPath(service.folders.list(), folder.id), created: folder.created };
    } });
  registerAction(registry, { id: 'files.folder.rename', risk: 'local-reversible', description: 'Rename a Files folder.',
    input: z.strictObject({ id, name: folderName }), apply: (input) => service.folders.rename(input) });
  registerAction(registry, { id: 'files.folder.move', risk: 'local-reversible', description: 'Move a Files folder into another folder, or to the top level with parentId null.',
    input: z.strictObject({ id, parentId: parent }), apply: (input) => service.folders.move(input) });
  registerAction(registry, { id: 'files.folder.color', risk: 'local-reversible', description: 'Set or clear a Files folder color.',
    input: z.strictObject({ id, color: z.enum(folderColors).nullable() }), apply: (input) => service.folders.color(input) });
  registerAction(registry, { id: 'files.folder.delete', risk: 'local-reversible', riskFor: agentDestructive,
    description: 'Move Files folders (and their subfolders) to Trash. Their items stay in their apps and show as unfiled until the folder is restored.',
    input: z.strictObject({ ids: z.array(id).min(1).max(200) }),
    approval: ({ ids }) => ({ title: 'Move folders to Trash?', confirmLabel: 'Move to Trash',
      detail: ids.map((folder) => folderPath(service.folders.list(), folder) || folder).join('\n') }),
    apply: ({ ids }, caller) => { service.folders.remove(ids, caller); return { trashed: ids.length }; } });
}

function registerItemCommands({ registry, service, preview }: FilesCommandPorts) {
  registerNativeAction(registry, { id: 'files.preview', risk: 'read', description: 'Render a large image preview for Quick Look.',
    input: z.strictObject({ key: fileItemKey }), apply: ({ key }) => preview(key) });
  registerAction(registry, { id: 'files.snapshot', risk: 'read', uiOnly: true, description: 'Read every folder and file for the Files page.',
    input: emptyInput, apply: () => service.snapshot() });
  registerAction(registry, { id: 'files.list', risk: 'read',
    description: 'List a Files folder (folders and items) or search file names. Sees all of the user\'s files: Library files, media, Docs, Sheets, Slides decks, Design boards and custom pages. Item keys look like "library:<id>".',
    input: listInput, apply: (input) => listFiles(service, input) });
  registerAction(registry, { id: 'files.move', risk: 'local-reversible',
    description: 'Put one or many items (keys from files.list or files.locate) into a folder by folderId or path, or back to the top level with folderId null.',
    input: z.strictObject({ keys, folderId: parent.optional(), path: path.optional() }),
    apply: ({ keys: items, folderId, path: value }) => {
      if (folderId === undefined && !value) throw new Error('Choose a folder, or pass folderId null for the top level.');
      return service.move(items, value ? ensureFolderPath(service, value).id : folderId ?? null);
    } });
  registerAction(registry, { id: 'files.rename', risk: 'local-reversible', description: 'Rename a file, doc, sheet, deck or design board by its item key.',
    input: z.strictObject({ key: fileItemKey, name: z.string().trim().min(1).max(200) }), apply: ({ key, name }) => service.rename(key, name) });
  registerAction(registry, { id: 'files.duplicate', risk: 'local-reversible', description: 'Duplicate a Library file, doc or sheet into the same folder.',
    input: z.strictObject({ key: fileItemKey }), apply: ({ key }) => service.duplicate(key) });
  registerAction(registry, { id: 'files.delete', risk: 'local-reversible', riskFor: agentDestructive,
    description: 'Move files to Trash (Docs and Sheets go to Office Trash). Restore them from Trash.',
    input: z.strictObject({ keys: keys.max(200) }),
    approval: ({ keys: items }) => ({ title: 'Move files to Trash?', confirmLabel: 'Move to Trash',
      detail: items.map((key) => { try { return service.find(key).name; } catch { return key; } }).join('\n') }),
    apply: ({ keys: items }, caller) => service.remove(items, caller) });
}

function registerFinding({ registry, service, office, navigate, read }: FilesCommandPorts) {
  registerAction(registry, { id: 'files.locate', risk: 'read',
    description: 'Find any of the user\'s files by name or content across Library, Media, Docs, Sheets, Slides, Design and pages. Returns the item key, its folder path and where it opens. Then call files.open to show it.',
    input: z.strictObject({ query: z.string().trim().min(1).max(240), limit: z.number().int().min(1).max(20).optional() }),
    apply: async ({ query, limit = 8 }) => {
      const { folders, items } = service.snapshot();
      return { matches: await locateFiles({ items, folders, query, limit, read }) };
    } });
  registerAction(registry, { id: 'files.open', risk: 'local-reversible',
    description: 'Show an item on the Files page with it selected (target "files", the default), open it in its own editor (target "editor"), or open a folder.',
    input: z.strictObject({ key: fileItemKey.optional(), folderId: id.optional(), target: z.enum(['files', 'editor']).optional() }),
    apply: async ({ key, folderId, target = 'files' }) => {
      if (!key) {
        navigate(filesHash({ folder: folderId && service.folders.folder(folderId).id }).slice(2));
        return { opened: 'files' };
      }
      const entry = service.find(key);
      let href = target === 'editor' ? entry.href : filesHash({ folder: entry.folderId, item: key });
      if (target === 'editor' && entry.office) href = officeHref(await office.request({ type: 'library', id: entry.id }) as OfficeItem);
      navigate(href.slice(2));
      return { opened: target, name: entry.name, folder: folderPath(service.folders.list(), entry.folderId) || null };
    } });
}

const organizeInput = z.strictObject({
  folders: z.array(z.strictObject({ path, keys })).min(1).max(50),
  summary: z.string().trim().max(400).optional().describe('One line explaining the plan to the user.'),
});

function organizePreview(service: FilesService, { folders, summary }: z.output<typeof organizeInput>) {
  const name = (key: string) => { try { return service.find(key).name; } catch { return key; } };
  const lines = folders.map(({ path: value, keys: items }) => `${value} (${items.length}): ${items.slice(0, 12).map(name).join(', ')}${items.length > 12 ? ', …' : ''}`);
  return { title: 'Organize files?', confirmLabel: 'Organize', detail: [summary, ...lines].filter(Boolean).join('\n\n') };
}

function registerOrganize({ registry, service }: FilesCommandPorts) {
  registerAction(registry, { id: 'files.organize', risk: 'bulk', riskFor: agentDestructive,
    description: 'Sort many files into folders in one step: give a plan of folder paths, each with item keys. Missing folders are created. The user approves the whole plan once. Nothing is deleted.',
    input: organizeInput, approval: (input) => organizePreview(service, input),
    apply: ({ folders }) => {
      const moved = folders.map(({ path: value, keys: items }) => {
        const folder = ensureFolderPath(service, value);
        service.move(items, folder.id);
        return { path: folderPath(service.folders.list(), folder.id), items: items.length, created: folder.created };
      });
      return { folders: moved, filesPage: filesHash() };
    } });
}

export function registerFilesCommands(ports: FilesCommandPorts & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerFolderCommands(ports);
  registerItemCommands(ports);
  registerFinding(ports);
  registerOrganize(ports);
  ports.ipcMain.handle(FILES_CHANNELS.request, (event, raw: unknown) => {
    ports.assertSender({ event });
    const { type, ...input } = filesRequest.parse(raw);
    return ports.registry.invoke(filesCommandIds[type], input, userCall());
  });
}

export { bindContentReader };
