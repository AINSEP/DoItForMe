import { bindMemoryTrash } from './composition/bridges/admin-trash-workspace.ts';
import type { TrashService } from './composition/bridges/admin-storage.ts';
import type { DesktopRegistry } from './commands/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { openChatMemory } from './composition/bridges/chat-adapters.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import { registerMemoryIpc } from './memory/ipc.ts';
import { buildMemoryTools } from '@difm/chat/tools';

export function wireDesktopMemory({ db, now, newId, changed, trash }: {
  db: DatabaseSync; trash: TrashService; now: () => number; newId: () => string; changed: () => void;
}) {
  const memory = openChatMemory({ db, now, newId, sqliteTransaction });
  bindMemoryTrash({ db, trash, changed });
  return {
    digest: memory.digest,
    tools: (conversationForRun?: (id: string) => string | undefined) => buildMemoryTools({ memory, changed, conversationForRun }),
    registerIpc: (ports: { registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void }) =>
      registerMemoryIpc({ ...ports, memory, changed, trash }),
  };
}

export type DesktopMemory = ReturnType<typeof wireDesktopMemory>;
