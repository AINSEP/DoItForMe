import { isInteractiveChat } from '../../commands/mcp.ts';
import { randomUUID } from 'node:crypto';
import { createLibraryPicture, createLibraryPreviews, readLibraryText, wordDocumentFormat } from '@difm/library-media/adapters';
import { buildLibraryTools, libraryRendererCommands, mediaTools } from '@difm/library-media/tools';
import { pageImageLongEdge } from '@difm/documents/adapters';
import type { DesktopLibrary } from '../bridges/library-resources.ts';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { bindLibraryVideo } from '../transport/library-video.ts';
import { mountLibraryTransport } from '../transport/library.ts';
import { bindLibraryFileActions, type LibraryDialogs } from '../bridges/library-files.ts';
import { moveToTrashReview } from '../../trash/ipc.ts';
import type { TrashService } from '../bridges/admin-storage.ts';
import type { CommandCaller } from '../../commands/service.ts';
import type { protocol as electronProtocol } from 'electron';

export { startDesktopLibrary } from '../bridges/library-resources.ts';
export { registerTranscriptionCommands } from '../bridges/library-transcription.ts';

type Mount = DesktopLibrary & LibraryDialogs & Parameters<typeof mountLibraryTransport>[0] & {
  tasks: Parameters<typeof bindLibraryFileActions>[0]['tasks'];
  trash: TrashService; protocol: Pick<typeof electronProtocol, 'handle'>;
  env: NodeJS.ProcessEnv; platform: NodeJS.Platform;
};

export function bindLibraryMedia({ protocol, env, platform, ...ports }: Mount) {
  const { library, files, readWord, readExcerpt, registry, trash, tasks } = ports;
  const previews = createLibraryPreviews({ files, env, platform, images: ports.images });
  const play = bindLibraryVideo({ protocol, library, files, token: randomUUID() });
  const catalog = libraryRendererCommands<CommandCaller>({ ...ports,
    access: (caller) => ({ interactive: Boolean(caller.tool) && isInteractiveChat(caller.chatScope ?? null),
      chatId: caller.chatScope?.libraryChatId, approved: workspaceFileGrants(caller.chatScope) }),
    validateTask: (input) => { tasks.typeFor(input); },
    moveToTrash: (id, caller) => { trash.move('library', [id], caller); },
    reviewTrash: (name) => moveToTrashReview('Library item', name),
    actions: bindLibraryFileActions(ports), preview: previews.read, play,
    readText: (item) => readLibraryText({ item, files, readWord, readExcerpt, maxChars: 120_000 }),
  });
  for (const definition of catalog) registry.register(definition);
  mountLibraryTransport(ports);
  return { close: async () => { previews.close(); await ports.scan.close(); await library.close(); } };
}

export { bindLibraryMedia as registerDesktopLibrary };

export function libraryCommands({ library, tasks, packages, scopeOf, stickies }: {
  library: DesktopLibrary; tasks: Parameters<typeof buildLibraryTools>[0]['tasks'];
  packages: Parameters<typeof buildLibraryTools>[0]['packages'];
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
  stickies: Parameters<typeof buildLibraryTools>[0]['stickies'];
}) {
  const access = { chatForRun: (input: { runId: string }) => scopeOf(input)?.libraryChatId,
    approvedFiles: (input: { runId: string }) => workspaceFileGrants(scopeOf(input)) };
  return [...buildLibraryTools({ ...library, tasks, packages, ...access, stickies,
    interactiveChat: (runId) => isInteractiveChat(scopeOf({ runId })),
    readText: (input) => readLibraryText({ ...input, ...library }),
    supportsWord: (item) => Boolean(library.readWord && wordDocumentFormat(item)),
    readPicture: createLibraryPicture({ files: library.files, images: library.images, longEdge: pageImageLongEdge }),
  }),
    ...mediaTools({ ...library, scopeOf: (input) => {
      const scope = scopeOf(input);
      const object = scope?.assistantContext?.object;
      return { interactive: isInteractiveChat(scope), chatId: scope?.libraryChatId, selected: object?.kind === 'media' ? object.id : undefined, approved: workspaceFileGrants(scope) };
    } })];
}
