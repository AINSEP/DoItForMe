import type { DatabaseSync } from 'node:sqlite';
import { MemoryInputError, type Memory } from '@difm/memory';
import { memoryDuplicateMessage, memoryRestoreFailure } from '../core/memory-i18n.js';
import type { ChatSqliteTransaction } from './sqlite-port.js';

type Draft = Parameters<Memory['create']>[0];
type Saved = { id: string; text: string; state: 'accepted' | 'candidate'; scope: string };

// Keep word order and symbols. Treat punctuation between words as a separator.
function wording(text: string) {
  return text.toLowerCase().replace(/(?<=\p{L})['’](?=\p{L})/gu, '').replace(/[\p{P}\s]+/gu, ' ').trim();
}

export function memoryDuplicates(db: DatabaseSync) {
  const rows = db.prepare(`
    SELECT id, text, state, conversation_id AS scope FROM memory_entries
    WHERE kind = ? AND conversation_id = ?
    ORDER BY state = 'accepted' DESC, text = ? DESC, pinned DESC, created_at, id
  `);
  const byId = db.prepare('SELECT id, text, kind, state, conversation_id AS scope FROM memory_entries WHERE id = ?');
  function find({ text, kind, conversationId = '' }: Draft, exclude?: string) {
    const key = wording(text);
    for (const row of rows.iterate(kind, conversationId, text)) {
      const entry = row as Saved;
      if (entry.id !== exclude && (entry.text === text || (key && wording(entry.text) === key))) return entry;
    }
  }
  const restore = db.prepare(`
    WITH input AS (SELECT CASE WHEN json_valid(?) THEN json_insert(?, '$.conversation_id', '') END AS payload)
    SELECT payload, json_extract(payload, '$.text') AS text, json_extract(payload, '$.kind') AS kind,
      json_extract(payload, '$.conversation_id') AS conversationId FROM input
  `);
  return {
    find,
    get: (id: string) => byId.get(id) as (Saved & Pick<Draft, 'kind'>) | undefined,
    prepareRestore: (snapshot: string | null) => {
      const row = restore.get(snapshot, snapshot) as (Draft & { payload: string | null }) | undefined;
      if (!row?.payload || typeof row.text !== 'string') throw new Error(memoryRestoreFailure);
      if (find(row)) throw new MemoryInputError(memoryDuplicateMessage);
      return row.payload;
    },
  };
}

type Ports = { memory: Memory; duplicates: ReturnType<typeof memoryDuplicates>; db: DatabaseSync; sqliteTransaction: ChatSqliteTransaction };

function saveExisting({ memory, duplicates }: Ports, draft: Draft) {
  const text = draft.text.replace(/\r\n?/gu, '\n').trim();
  const existing = duplicates.find({ ...draft, text });
  if (!existing) return memory.create(draft);
  memory.edit({ ...draft, id: existing.id });
  if (existing.state === 'candidate') memory.decide({ id: existing.id, accept: true });
  return { id: existing.id };
}

export function withMemoryDuplicateWrites(ports: Ports) {
  const { memory, db, duplicates, sqliteTransaction } = ports;
  function write<T>(run: () => T) {
    let result!: T;
    sqliteTransaction({ db, work: () => { result = run(); } });
    return result;
  }
  return {
    ...memory,
    prepareRestore: duplicates.prepareRestore,
    create: (draft: Draft) => write(() => saveExisting(ports, draft)),
    propose: (input: Parameters<Memory['propose']>[0]) => write(() => memory.propose(input)),
    edit: (draft: Parameters<Memory['edit']>[0]) => write(() => {
      const current = duplicates.get(draft.id);
      const next = { ...draft, conversationId: draft.conversationId ?? current?.scope };
      const duplicate = duplicates.find(next, draft.id);
      if (duplicate && (!current || current.kind !== next.kind || current.scope !== (next.conversationId ?? '') ||
        wording(current.text) !== wording(next.text))) throw new MemoryInputError(memoryDuplicateMessage);
      memory.edit(draft);
    }),
    decide: (input: Parameters<Memory['decide']>[0]) => write(() => {
      const current = input.accept ? duplicates.get(input.id) : undefined;
      if (current?.state === 'candidate' && duplicates.find({ ...current, conversationId: current.scope }, current.id)?.state === 'accepted') {
        throw new MemoryInputError(memoryDuplicateMessage);
      }
      memory.decide(input);
    }),
  };
}
