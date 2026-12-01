import type { DesktopRegistry } from './commands/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createMemory, createSqliteMemoryStorage, memorySchemaV1 } from '@difm/memory';
import { sqliteTransaction } from './sqlite-client.ts';
import { registerMemoryIpc } from './memory/ipc.ts';
import { buildMemoryTools } from './memory/tools.ts';

export function wireDesktopMemory({ db, now, newId, changed }: {
  db: DatabaseSync; now: () => number; newId: () => string; changed: () => void;
}) {
  sqliteTransaction({ db, work: () => db.exec(memorySchemaV1) });
  const memory = createMemory({ storage: createSqliteMemoryStorage({ db }), now, newId });
  return {
    digest: memory.digest,
    tools: buildMemoryTools({ memory, changed }),
    registerIpc: (ports: { registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void }) =>
      registerMemoryIpc({ ...ports, memory, changed }),
  };
}

export type DesktopMemory = ReturnType<typeof wireDesktopMemory>;
