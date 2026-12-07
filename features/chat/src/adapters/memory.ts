import type { DatabaseSync } from 'node:sqlite';
import { createMemory, createSqliteMemoryStorage, MemoryInputError, migrateMemory, type Memory } from '@difm/memory';
import { redactSecrets } from '@difm/contracts';
import type { ChatSqliteTransaction } from './sqlite-port.js';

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

export function openChatMemory({ db, now, newId, sqliteTransaction }: {
  db: DatabaseSync; now: () => number; newId: () => string; sqliteTransaction: ChatSqliteTransaction;
}) {
  sqliteTransaction({ db, work: () => migrateMemory({ db }) });
  return withVaultRedaction(createMemory({ storage: createSqliteMemoryStorage({ db }), now, newId }));
}
