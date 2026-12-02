import { libraryKinds, libraryLinkKinds, type Library } from '@difm/library';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { fieldsSchema, pageNumber, pageRange, reviewSubmission, scanEngine, tableSchema } from '../../contracts/ocr.ts';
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
export const libraryTags = z.array(z.string().max(48)).max(20);
export const librarySearch = {
  query: z.string().max(240).optional(), tag: z.string().max(48).optional(),
  kinds: z.array(z.enum(libraryKinds)).max(4).optional(),
};
const filter = z.strictObject({
  ...librarySearch, link: targetLink.optional(), limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});
const command = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), filter }),
  z.strictObject({ type: z.literal('pick'), taskId }),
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
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: Library; files: LibraryFileStore; scan: ScanService; tasks: TaskService; previews: LibraryPreviews;
  readWord?: ReturnType<typeof bindWordReader>;
  play: (input: { id: string }) => string;
};

function requests({ library, tasks, previews, play, readWord, scan, ...ports }: LibraryIpc) {
  const actions = bindLibraryFileActions({ ...ports, library, tasks });
  const changeLink = (input: { id: string; link: z.infer<typeof targetLink> }) => {
    if (input.link.kind !== 'task') throw new Error('Choose a task to attach this item to.');
    return library.link({ ...input, authorize: () => { tasks.typeFor({ id: input.link.targetId, actor: 'user' }); } });
  };
  const handlers = {
    ...actions, play, link: changeLink, unlink: library.unlink, links: library.links, tags: library.tags, share: library.share,
    list: (input: { filter: z.infer<typeof filter> }) => library.list(input.filter),
    get: ({ id }: { id: string }) => library.get({ id }) ?? null,
    text: ({ id }: { id: string }) => {
      const item = libraryItem({ library, id });
      return ocrExcerpt({ scan, id, maxChars: 120_000 }) ?? readLibraryText({ item, files: ports.files, readWord, maxChars: 120_000 });
    },
    ocr: scan.scan,
    'ocr-state': scan.state,
    'ocr-preview': scan.preview,
    'extract-fields': (input: Extract<z.infer<typeof command>, { type: 'extract-fields' }>) => scan.extract({ ...input, mode: 'fields' }),
    'extract-table': (input: Extract<z.infer<typeof command>, { type: 'extract-table' }>) => scan.extract({ ...input, mode: 'table' }),
    'extract-save': scan.save,
    preview: ({ id }: { id: string }) => previews.read(libraryItem({ library, id })),
  };
  return {
    drop: actions.drop,
    run: (request: z.infer<typeof command>) => {
      // Each command was validated against the corresponding handler's argument shape above.
      const handle = handlers[request.type] as (input: typeof request) => unknown;
      return handle(request);
    },
  };
}

export function registerLibraryIpc(ports: LibraryIpc) {
  const { ipcMain, assertSender } = ports;
  const operations = requests(ports);
  ipcMain.handle(LIBRARY_CHANNELS.request, (event, raw: unknown) => {
    assertSender({ event });
    const parsed = command.safeParse(raw);
    if (!parsed.success) throw new Error('Invalid Library request.');
    return operations.run(parsed.data);
  });
  ipcMain.handle(LIBRARY_CHANNELS.drop, (event, raw: unknown) => {
    assertSender({ event });
    const parsed = drop.safeParse(raw);
    if (!parsed.success) throw new Error('Drop up to 20 local files at a time.');
    return operations.drop(parsed.data);
  });
}
