import { openExternalSafe } from '../../../contracts/external-link.ts';
import { createChatFiles } from '@difm/chat/adapters';
import { chatAttachmentSource, maxChatFilesBytes } from '@difm/contracts';
import { createImageThumbnail } from './library-io.ts';
import { registerChatFileCommands } from '../../chat/tools.ts';
import type { ChatReferences } from '../../chat-references.ts';
import type { DesktopRegistry } from '../../commands/service.ts';
import type { DesktopLibrary } from './library-resources.ts';
import type { ServicePorts } from '../ports.ts';

export function bindChatFiles({ library, references, registry, shell, ...ports }: Pick<ServicePorts, 'userData' | 'shell'> &
  Pick<Parameters<typeof createChatFiles>[0], 'conversations'> & {
    library: DesktopLibrary; references: ChatReferences; registry: DesktopRegistry;
  }) {
  const image = createImageThumbnail({ width: 1800, height: 1800, quality: 86 });
  const files = createChatFiles({ ...ports, library: {
    get: library.library.get, links: library.library.links,
    saveChatBatch: ({ conversationId, files }) => library.library.saveBatch({
      inputs: files.map(({ name, bytes }) => ({
        name, source: chatAttachmentSource, link: { kind: 'chat', targetId: conversationId },
        stage: ({ name }) => library.files.stageBytes({ name, bytes: new Uint8Array(bytes), limit: maxChatFilesBytes }),
      })),
    }),
    readChatImage: (item) => image({ filePath: library.files.blobPath(item), mime: item.mime }),
  } });
  registerChatFileCommands(registry, { ...files, references: references.get,
    openPublicLink: (url) => openExternalSafe(url, (href) => shell.openExternal(href)) });
  return files;
}
