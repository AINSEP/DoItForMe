import type { MediaEdits } from './media-edits.ts';
import { libraryKinds, libraryLinkKinds, type Library } from '@difm/library';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { LIBRARY_CHANNELS } from '../../contracts/library.ts';
import type { TaskService } from '../tasks/service.ts';
import { bindLibraryFileActions, libraryItem, type LibraryDialogs, type LibraryFileStore } from './files.ts';
import type { LibraryPreviews } from './previews.ts';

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
  z.strictObject({ type: z.literal('mediaState'), id }),
  z.strictObject({ type: z.literal('mediaReview'), id, token: z.uuid(), accept: z.boolean() }),
  z.strictObject({ type: z.literal('mediaUndo'), id, revision: z.string().regex(/^[a-f0-9]{64}$/u) }),
  z.strictObject({ type: z.enum(['delete', 'export', 'preview', 'play', 'links', 'get']), id }),
  z.strictObject({ type: z.enum(['link', 'unlink']), id, link: targetLink }),
  z.strictObject({ type: z.literal('tags'), id, tags: libraryTags }),
  z.strictObject({ type: z.literal('share'), id, shared: z.boolean() }),
]);
const drop = z.strictObject({ filePaths: z.array(z.string().min(1).max(32_768)).min(1).max(20), taskId });

type LibraryIpc = LibraryDialogs & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: Library; files: LibraryFileStore; tasks: TaskService; previews: LibraryPreviews; mediaEdits: MediaEdits;
  play: (input: { id: string }) => string;
};

function requests({ library, tasks, previews, play, mediaEdits, ...ports }: LibraryIpc) {
  const actions = bindLibraryFileActions({ ...ports, library, tasks });
  const changeLink = (input: { id: string; link: z.infer<typeof targetLink> }) => {
    if (input.link.kind !== 'task') throw new Error('Choose a task to attach this item to.');
    return library.link({ ...input, authorize: () => { tasks.typeFor({ id: input.link.targetId, actor: 'user' }); } });
  };
  const handlers = {
    ...actions, play, link: changeLink, unlink: library.unlink, links: library.links, tags: library.tags, share: library.share,
    list: (input: { filter: z.infer<typeof filter> }) => library.list(input.filter),
    get: ({ id }: { id: string }) => libraryItem({ library, id }),
    mediaState: ({ id }: { id: string }) => mediaEdits.inspect(id),
    mediaReview: ({ id, token, accept }: { id: string; token: string; accept: boolean }) => mediaEdits.review(id, token, accept),
    mediaUndo: ({ id, revision }: { id: string; revision: string }) => mediaEdits.undo(id, revision),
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
