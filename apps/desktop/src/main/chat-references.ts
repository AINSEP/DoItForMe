import { createChatReferences as openReferences, type ChatReferences } from './composition/bridges/chat-adapters.ts';
import { registerChatReferenceCommands } from '@difm/chat/tools';
import type { DesktopRegistry } from './commands/service.ts';
import { liveRecord } from './composition/bridges/admin-storage.ts';
import { sqliteTransaction } from './sqlite-client.ts';

export function createChatReferences({ registry, ...ports }:
  Omit<Parameters<typeof openReferences>[0], 'liveChat' | 'sqliteTransaction'> & { registry: DesktopRegistry }): ChatReferences {
  const references = openReferences({ ...ports, liveChat: liveRecord('chat', 'ai_chats.id'), sqliteTransaction });
  registerChatReferenceCommands({ registry, ...references });
  return references;
}
export { referenceContext } from './composition/bridges/chat-adapters.ts';
export { chatReferencesInput } from '@difm/chat/tools';
export type { ChatReferences };
