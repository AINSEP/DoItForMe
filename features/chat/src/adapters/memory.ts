import type { DatabaseSync } from 'node:sqlite';
import { createMemory, createSqliteMemoryStorage, MemoryCredentialError, migrateMemory, type Memory } from '@difm/memory';
import { redactSecrets } from '@difm/contracts';
import type { ChatSqliteTransaction } from './sqlite-port.js';
import { memoryDuplicates, withMemoryDuplicateWrites } from './memory-duplicates.js';

function safeMemoryText(text: string) {
  return redactSecrets({ input: text }, { policy: 'exact-only' });
}

function checkMemoryDraft({ text }: { text: string }) {
  if (safeMemoryText(text) !== text) throw new MemoryCredentialError();
}

// Keep the display in sync with the existing recall renderer until it exposes its budget.
const recallCharacterLimit = 2200;

function visibleDigest(text: string) {
  if (safeMemoryText(text) === text) return text;
  const [title, guidance, ...entries] = text.split('\n');
  const visible = entries.filter((line) => safeMemoryText(line) === line);
  const digest = [title, guidance, ...visible].join('\n');
  return visible.length && safeMemoryText(digest) === digest ? digest : '';
}

function withVaultRedaction(memory: ReturnType<typeof withMemoryDuplicateWrites>, readGlobalDigest: () => string) {
  const safe = <T extends { text: string }>(entry: T): T => ({ ...entry, text: safeMemoryText(entry.text) });
  return {
    ...memory,
    summary: () => ({
      ...memory.summary((text) => safeMemoryText(text) === text),
      recall: { used: visibleDigest(readGlobalDigest()).length, limit: recallCharacterLimit },
    }),
    create: (input: Parameters<Memory['create']>[0]) => { checkMemoryDraft(input); return memory.create(input); },
    edit: (input: Parameters<Memory['edit']>[0]) => { checkMemoryDraft(input); return memory.edit(input); },
    propose: (input: Parameters<Memory['propose']>[0]) => { checkMemoryDraft(input.draft); return memory.propose(input); },
    search: (input: Parameters<Memory['search']>[0]) => memory.search(input).map(safe),
    list: (input: Parameters<Memory['list']>[0]) => { const page = memory.list(input); return { ...page, entries: page.entries.map(safe) }; },
    digest: (input: Parameters<Memory['digest']>[0]) => visibleDigest(memory.digest(input)),
  };
}

export function openChatMemory({ db, now, newId, sqliteTransaction }: {
  db: DatabaseSync; now: () => number; newId: () => string; sqliteTransaction: ChatSqliteTransaction;
}) {
  sqliteTransaction({ db, work: () => migrateMemory({ db }) });
  const storage = createSqliteMemoryStorage({ db });
  const duplicates = memoryDuplicates(db);
  const memory = createMemory({ storage: {
    ...storage,
    insert: (entry) => entry.state === 'candidate' && duplicates.find(entry) ? 'duplicate' : storage.insert(entry),
  }, now, newId });
  const readOnly = createMemory({ storage: { ...storage, touch: () => {} }, now, newId });
  return withVaultRedaction(withMemoryDuplicateWrites({ memory, duplicates, db, sqliteTransaction }), () => readOnly.digest({ query: '' }));
}
