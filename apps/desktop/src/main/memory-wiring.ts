import { bindMemoryTrash } from './composition/bridges/admin-trash-workspace.ts';
import type { TrashService } from './composition/bridges/admin-storage.ts';
import type { DesktopRegistry } from './commands/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { openChatMemory } from './composition/bridges/chat-adapters.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import { registerMemoryIpc } from './memory/ipc.ts';
import { buildMemoryTools, waitingMemories, type MemoryProposalPolicy } from '@difm/chat/tools';

export function wireDesktopMemory({ db, now, newId, changed, trash }: {
  db: DatabaseSync; trash: TrashService; now: () => number; newId: () => string; changed: () => void;
}) {
  let onManualSave: ((id: string) => void) | undefined;
  const memory = openChatMemory({ db, now, newId, sqliteTransaction, onManualSave: (id) => onManualSave?.(id) });
  bindMemoryTrash({ db, trash, changed, prepareRestore: memory.prepareRestore });
  let policy: MemoryProposalPolicy | undefined;
  return {
    digest: memory.digest,
    /** The raw memory the learning ledger writes through. */
    raw: memory,
    /** Learning sets this so memory.propose applies safe items and records them in the ledger. */
    setManualSaveHandler: (next: (id: string) => void) => { onManualSave = next; },
    setProposalPolicy: (next: MemoryProposalPolicy) => { policy = next; },
    tools: (conversationForRun?: (id: string) => string | undefined) => buildMemoryTools({ memory, changed, conversationForRun, policy: () => policy }),
    waiting: (conversationForRun?: (id: string) => string | undefined) => waitingMemories({ memory, conversationForRun }),
    registerIpc: (ports: { registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void }) =>
      registerMemoryIpc({ ...ports, memory, changed, trash }),
  };
}

export type DesktopMemory = ReturnType<typeof wireDesktopMemory>;
