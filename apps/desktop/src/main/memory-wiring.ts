import { bindMemoryTrash } from './trash/bindings.ts';
import type { TrashService } from './trash/service.ts';
import type { DesktopRegistry } from './commands/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createMemory, createSqliteMemoryStorage, MemoryInputError, migrateMemory, type Memory } from '@difm/memory';
import { redactSecrets } from '../contracts/redaction.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import { registerMemoryIpc } from './memory/ipc.ts';
import { buildMemoryTools } from './memory/tools.ts';

function safeMemoryText(text: string) {
  return redactSecrets({ input: text }, { policy: 'exact-only' });
}

function checkMemoryDraft({ text }: { text: string }) {
  if (safeMemoryText(text) !== text) throw new MemoryInputError('Memory appears to contain a credential. Store credentials in the encrypted vault.');
}

function withVaultRedaction(memory: Memory): Memory {
  const safe = <T extends { text: string }>(entry: T): T => ({ ...entry, text: safeMemoryText(entry.text) });
  return {
    ...memory,
    create: (input) => { checkMemoryDraft(input); return memory.create(input); },
    edit: (input) => { checkMemoryDraft(input); return memory.edit(input); },
    propose: (input) => { checkMemoryDraft(input.draft); return memory.propose(input); },
    search: (input) => memory.search(input).map(safe),
    list: (input) => { const page = memory.list(input); return { ...page, entries: page.entries.map(safe) }; },
    digest: (input) => safeMemoryText(memory.digest(input)),
  };
}

export function wireDesktopMemory({ db, now, newId, changed, trash }: {
  db: DatabaseSync; trash: TrashService; now: () => number; newId: () => string; changed: () => void;
}) {
  sqliteTransaction({ db, work: () => migrateMemory({ db }) });
  bindMemoryTrash({ db, trash, changed });
  const memory = withVaultRedaction(createMemory({ storage: createSqliteMemoryStorage({ db }), now, newId }));
  return {
    digest: memory.digest,
    tools: (conversationForRun?: (id: string) => string | undefined) => buildMemoryTools({ memory, changed, conversationForRun }),
    registerIpc: (ports: { registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void }) =>
      registerMemoryIpc({ ...ports, memory, changed, trash }),
  };
}

export type DesktopMemory = ReturnType<typeof wireDesktopMemory>;
