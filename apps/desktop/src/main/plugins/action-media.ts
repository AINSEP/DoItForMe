import { lstat } from 'node:fs/promises';
import { visibleItem } from '@difm/library-media/tools';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { emitChatSurface } from '../chat-render-tool.ts';
import type { MediaAccess } from '../composition/bridges/extensions-adapters.ts';

type HostAccess = { library: DesktopLibrary; chatId?: string; approved?: readonly string[] };

export function bindPluginMedia({ library: { library, files }, chatId, approved }: HostAccess): MediaAccess {
  return {
    chatId,
    findImage: (reference) => visibleItem({ library, reference, chatId: chatId ?? '', approved }),
    pathFor: (item) => files.blobPath(item),
    render: emitChatSurface,
    save: (inputs, signal) => {
      const link = chatId ? { kind: 'chat' as const, targetId: chatId } : undefined;
      return library.saveBatch({ inputs: inputs.map(({ filePath, name, kind }) => ({
        name, source: 'artifact', link, validate: () => signal.throwIfAborted(),
        stage: async () => {
          if (!(await lstat(filePath)).isFile()) throw new Error('Invalid generated file.');
          const staged = await files.stageFile({ name, filePath });
          if (staged.info.kind === kind) return staged;
          await staged.discard({});
          throw new Error('The generated file has an unexpected media type.');
        },
      })) });
    },
  };
}
