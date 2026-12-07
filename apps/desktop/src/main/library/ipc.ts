import { workspaceFileGrants } from '../workspace-files.ts';
import type { MediaEdits } from './media-edits.ts';
import { moveToTrashReview } from '../trash/ipc.ts';
import type { TrashService } from '../trash/service.ts';
import { jsonOutput, command, nativeOutput } from '../commands/actions.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { visibleItem } from './tools.ts';
import { librarySearch, libraryTags } from './schemas.ts';
import { libraryLinkKinds, type Library } from '@difm/library';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { fieldsSchema, pageNumber, pageRange, reviewSubmission, scanEngine, tableSchema } from '../../contracts/ocr.ts';
import { registerScanCommands, scanCommandIds } from '../ocr/tools.ts';
import type { ScanService } from '../ocr/service.ts';
import { ocrExcerpt } from '../ocr/excerpt.ts';
import { LIBRARY_CHANNELS } from '../../contracts/library.ts';
import type { TaskService } from '../tasks/service.ts';
import type { bindWordReader } from '../notes/adapters/word.ts';
import { bindLibraryFileActions, libraryItem, type LibraryDialogs, type LibraryFileStore } from './files.ts';
import type { LibraryPreviews } from './previews.ts';
import { readLibraryText } from './text.ts';

const id = z.uuid();
const taskId = id.optional();
const targetLink = z.strictObject({ kind: z.enum(libraryLinkKinds), targetId: z.string().min(1).max(160) });
const filter = z.strictObject({
  ...librarySearch, link: targetLink.optional(), limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});
const requestInput = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), filter }),
  z.strictObject({ type: z.literal('pick'), taskId }),
  z.strictObject({ type: z.literal('mediaState'), id }),
  z.strictObject({ type: z.literal('mediaReview'), id, token: z.uuid(), accept: z.boolean() }),
  z.strictObject({ type: z.literal('mediaUndo'), id, revision: z.string().regex(/^[a-f0-9]{64}$/u) }),
  z.strictObject({ type: z.enum(['get', 'text', 'delete', 'export', 'preview', 'play', 'links']), id }),
  z.strictObject({ type: z.enum(['link', 'unlink']), id, link: targetLink }),
  z.strictObject({ type: z.literal('tags'), id, tags: libraryTags }),
  z.strictObject({ type: z.literal('share'), id, shared: z.boolean() }),
  z.strictObject({ type: z.literal('ocr'), id, range: pageRange.optional(), engine: scanEngine }),
  z.strictObject({ type: z.literal('ocr-state'), id }),
  z.strictObject({ type: z.literal('ocr-preview'), id, page: pageNumber }),
  z.strictObject({ type: z.literal('extract-fields'), id, range: pageRange.optional(), schema: fieldsSchema }),
  z.strictObject({ type: z.literal('extract-table'), id, range: pageRange.optional(), schema: tableSchema }),
  z.strictObject({ type: z.literal('extract-save'), id, submission: reviewSubmission }),
]);
const drop = z.strictObject({ filePaths: z.array(z.string().min(1).max(32_768)).min(1).max(20), taskId });

type LibraryIpc = LibraryDialogs & {
  registry: DesktopRegistry; trash: TrashService;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: Library; files: LibraryFileStore; scan: ScanService; tasks: TaskService; previews: LibraryPreviews; mediaEdits: MediaEdits;
  readWord?: ReturnType<typeof bindWordReader>;
  play: (input: { id: string }) => string;
};

function allowed({ library, id, caller }: { library: Library; id: string; caller: CommandCaller }) {
  caller.signal?.throwIfAborted();
  return caller.actor === 'user' ? libraryItem({ id, library })
    : visibleItem({ library, reference: 'LIB:' + id, chatId: caller.scope, approved: workspaceFileGrants(caller.chatScope) });
}

const fileId = z.strictObject({ id });

function registerLibraryLinks({ registry, library, tasks }: LibraryIpc) {
  const linkInput = fileId.extend({ link: targetLink });
  const itemLinks = (input: z.output<typeof fileId>, caller: CommandCaller) => {
    allowed({ library, ...input, caller });
    return library.links(input);
  };
  registry.register(command({ output: jsonOutput, id: 'library.linkTask', description: 'Link a Library item to an available task.',
    input: linkInput, risk: 'local-reversible', background: true, apply: (input, caller) => {
      if (input.link.kind !== 'task') throw new Error('Choose a task to attach this item to.');
      return library.link({ ...input, authorize: () => {
        allowed({ library, ...input, caller });
        tasks.typeFor({ id: input.link.targetId, actor: caller.actor });
      } });
    } }));
  registry.register(command({ output: jsonOutput, id: 'library.unlink', description: 'Remove a link from a Library item.',
    risk: 'local-reversible', background: true, input: linkInput,
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    revision: (input, caller) => JSON.stringify(itemLinks(input, caller)),
    apply: (input, caller) => {
      if (caller.actor === 'user') return library.unlink(input);
      const expected = JSON.stringify(itemLinks(input, caller));
      return library.unlink({ ...input, authorize: () => {
        if (JSON.stringify(itemLinks(input, caller)) !== expected) throw new Error('The Library links changed. Review the current links.');
      } });
    } }));
  registry.register(command({ output: jsonOutput, id: 'library.links', description: 'List the links of a Library item.',
    risk: 'read', background: true, input: fileId, apply: itemLinks }));
}

function registerLibraryEdits({ registry, library, trash }: LibraryIpc) {
  registry.register(command({ output: jsonOutput, id: 'library.delete', description: 'Move a Library file, document, spreadsheet, slide deck or media item to Trash after approval in chat.',
    risk: 'destructive', input: fileId,
    revision: (input, caller) => JSON.stringify(allowed({ library, ...input, caller })),
    approval: (input, caller) => moveToTrashReview('Library item', allowed({ library, ...input, caller }).name),
    apply: (input, caller) => {
      allowed({ library, ...input, caller });
      trash.move('library', [input.id], caller);
      return true;
    } }));
  registry.register(command({ output: jsonOutput, id: 'library.tags', description: 'Replace tags on a Library item.',
    risk: 'local-reversible', background: true, input: fileId.extend({ tags: libraryTags }),
    apply: (input, caller) => library.tags({ ...input, authorize: () => { allowed({ library, ...input, caller }); } }) }));
  registry.register(command({ output: jsonOutput, id: 'library.share', description: 'Change chat visibility of a Library item.',
    risk: 'local-reversible', uiOnly: true, input: fileId.extend({ shared: z.boolean() }), apply: library.share }));
}

function registerLibraryNative({ registry, library, previews, play, readWord, scan, ...ports }: LibraryIpc) {
  const actions = bindLibraryFileActions({ ...ports, library });
  const media = ports.mediaEdits;
  registry.register(command({ ...nativeOutput, id: 'library.mediaState', input: fileId, risk: 'read',
    description: 'Inspect the current Media item.', apply: ({ id }) => media.inspect(id) }));
  registry.register(command({ ...nativeOutput, id: 'library.mediaReview', input: fileId.extend({ token: z.uuid(), accept: z.boolean() }), risk: 'local-reversible',
    description: 'Review an image proposal.', apply: ({ id, token, accept }) => media.review(id, token, accept) }));
  registry.register(command({ ...nativeOutput, id: 'library.mediaUndo', input: fileId.extend({ revision: z.string().regex(/^[a-f0-9]{64}$/u) }), risk: 'local-reversible',
    description: 'Undo the current image edit.', apply: ({ id, revision }) => media.undo(id, revision) }));
  registry.register(command({ ...nativeOutput, id: 'library.pick', input: z.strictObject({ taskId }), risk: 'bulk',
    description: 'Import files selected by the user.', apply: actions.pick }));
  registry.register(command({ ...nativeOutput, id: 'library.drop', input: drop, risk: 'bulk',
    description: 'Import local files dropped by the user.', apply: actions.drop }));
  registry.register(command({ ...nativeOutput, id: 'library.export', input: fileId, risk: 'external',
    description: 'Save a Library item to a folder chosen by the user.', apply: actions.export }));
  registry.register(command({ ...nativeOutput, id: 'library.play', input: fileId, risk: 'read',
    description: 'Open a local media stream in the player.', apply: play }));
  registry.register(command({ ...nativeOutput, id: 'library.preview', input: fileId, risk: 'read',
    description: 'Load a preview in the native Library viewer.', apply: (input) => previews.read(libraryItem({ library, ...input })) }));
  registry.register(command({ ...nativeOutput, id: 'library.getLocal', input: fileId, risk: 'read',
    description: 'Read a local Library item for the renderer.', apply: (input) => library.get(input) ?? null }));
  registry.register(command({ ...nativeOutput, id: 'library.text', input: fileId, risk: 'read',
    description: 'Load text in the Library viewer.', apply: ({ id }) => {
      const item = libraryItem({ library, id });
      return ocrExcerpt({ scan, id, maxChars: 120_000 }) ?? readLibraryText({ item, files: ports.files, readWord, maxChars: 120_000 });
    } }));
  registry.register(command({ ...nativeOutput, id: 'library.listLocal', input: z.strictObject({ filter }), risk: 'read',
    description: 'List all local Library items for the renderer.', apply: (input) => library.list(input.filter) }));
}

export function registerLibraryIpc(ports: LibraryIpc) {
  const { ipcMain, assertSender, registry } = ports;
  registerLibraryEdits(ports);
  registerLibraryLinks(ports);
  registerLibraryNative(ports);
  registerScanCommands(ports);
  ipcMain.handle(LIBRARY_CHANNELS.request, async (event, raw: unknown) => {
    assertSender({ event });
    const { type, ...input } = requestInput.parse(raw);
    if (type in scanCommandIds) {
      return registry.invoke(scanCommandIds[type as keyof typeof scanCommandIds], input, userCall());
    }
    const native = { list: 'listLocal', link: 'linkTask', get: 'getLocal' } as const;
    const operation = type in native ? native[type as keyof typeof native] : type;
    return registry.invoke('library.' + operation, input, userCall());
  });
  ipcMain.handle(LIBRARY_CHANNELS.drop, async (event, raw: unknown) => {
    assertSender({ event });
    return registry.invoke('library.drop', raw, userCall());
  });
}
