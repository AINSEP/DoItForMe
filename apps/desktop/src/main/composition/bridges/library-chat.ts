import { openExternalSafe } from '../../../contracts/external-link.ts';
import { createChatFiles } from '../../chat-files.ts';
import { registerChatFileCommands } from '../../chat/tools.ts';
import type { ChatReferences } from '../../chat-references.ts';
import type { DesktopRegistry } from '../../commands/service.ts';
import type { DesktopLibrary } from '../../library-wiring.ts';
import type { ServicePorts } from '../ports.ts';

export function bindChatFiles({ library, references, registry, shell, ...ports }: Pick<ServicePorts, 'userData' | 'shell'> &
  Pick<Parameters<typeof createChatFiles>[0], 'conversations'> & {
    library: DesktopLibrary; references: ChatReferences; registry: DesktopRegistry;
  }) {
  const files = createChatFiles({ ...library, ...ports });
  registerChatFileCommands(registry, { ...files, references: references.get,
    openPublicLink: (url) => openExternalSafe(url, (href) => shell.openExternal(href)) });
  return files;
}
