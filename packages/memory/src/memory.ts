import { memoryMatch, renderDigest } from './recall.js';
import { memoryPageSize, type MemoryDraft, type MemoryEntry, type MemoryPage, type MemoryPageInput, type MemoryStorage, type MemorySummary } from './model.js';
import { canPreviewMemory, MemoryInputError, validateDraft } from './write-policy.js';

const candidatePool = 24;
const searchLimit = 6;
const deletedMessage = 'This memory entry is no longer available.';
const duplicateMessage = 'This memory already exists. Check Saved and Candidates.';

function requireChange({ changed }: { changed: boolean }) {
  if (!changed) throw new MemoryInputError(deletedMessage);
}

function readPage({ storage, state, query, offset }: MemoryPageInput & { storage: MemoryStorage }): MemoryPage {
  const match = memoryMatch({ query, mode: 'search' });
  if (!match && query.trim()) return { entries: [], nextOffset: null };
  const rows = storage.list({ state, match, offset, limit: memoryPageSize + 1 });
  return { entries: rows.slice(0, memoryPageSize), nextOffset: rows.length > memoryPageSize ? offset + memoryPageSize : null };
}

function recall({ storage, query, at, conversationId }: { storage: MemoryStorage; query: string; at: number; conversationId: string }) {
  const match = memoryMatch({ query, mode: 'recall' });
  const pinned = storage.pinned({ limit: candidatePool, conversationId });
  const relevant = match ? storage.unpinned({ limit: candidatePool, match, conversationId }) : [];
  const recent = storage.unpinned({ limit: candidatePool, match: '', conversationId });
  const ranked = new Map([...pinned, ...relevant, ...recent].map((entry) => [entry.id, entry]));
  const digest = renderDigest({ entries: [...ranked.values()] });
  storage.touch({ ids: digest.ids, at });
  return digest.text;
}

type MemoryPorts = { storage: MemoryStorage; now: () => number; newId: () => string };

function bindWrites({ storage, now, newId }: MemoryPorts) {
  function add({ draft, runId }: { draft: MemoryDraft; runId?: string }) {
    const entry: MemoryEntry = {
      ...validateDraft(draft), id: newId(), pinned: false, createdAt: now(), usedAt: null,
      state: runId ? 'candidate' : 'accepted', source: runId ? 'assistant' : 'user', sourceRunId: runId ?? null,
    };
    const result = storage.insert(entry);
    if (result === 'full') throw new MemoryInputError('The candidate limit was reached. Review pending candidates in Memory.');
    return { id: entry.id, result };
  }

  return {
    create: (draft: MemoryDraft) => {
      const { id, result } = add({ draft });
      if (result === 'duplicate') throw new MemoryInputError(duplicateMessage);
      return { id };
    },
    edit: ({ id, ...draft }: MemoryDraft & { id: string }) => {
      const result = storage.edit({ id, ...validateDraft(draft), conversationId: draft.conversationId });
      if (result === 'duplicate') throw new MemoryInputError(duplicateMessage);
      requireChange({ changed: result === 'saved' });
    },
    propose: ({ runId, draft }: { runId: string; draft: MemoryDraft }) => {
      if (!runId) throw new MemoryInputError('A live run is required to propose memory.');
      const { id, result } = add({ draft, runId });
      return result === 'duplicate' ? { status: 'duplicate' as const } : { status: 'pending' as const, id };
    },
    decide: (input: { id: string; accept: boolean }) => {
      if (input.accept) {
        const candidate = storage.getCandidate(input);
        if (!candidate) throw new MemoryInputError(deletedMessage);
        validateDraft(candidate);
      }
      requireChange({ changed: storage.decide(input) });
    },
    pin: (input: { id: string; pinned: boolean }) => requireChange({ changed: storage.pin(input) }),
    delete: (input: { id: string }) => requireChange({ changed: storage.delete(input) }),
  };
}

function readPreviews(storage: MemoryStorage, isVisible: (text: string) => boolean) {
  const previews: string[] = [];
  for (let offset = 0; previews.length < 3; offset += memoryPageSize) {
    const rows = storage.list({ state: 'accepted', match: '', limit: memoryPageSize, offset, conversationId: '' });
    const safe = rows.filter(({ text }) => canPreviewMemory(text) && isVisible(text));
    previews.push(...safe.map(({ text }) => text).slice(0, 3 - previews.length));
    if (rows.length < memoryPageSize) break;
  }
  return previews;
}

export function createMemory({ storage, now, newId }: MemoryPorts) {
  return {
    ...bindWrites({ storage, now, newId }),
    summary: (isVisible: (text: string) => boolean = () => true): MemorySummary => ({
      saved: storage.count('accepted'),
      pending: storage.count('candidate'),
      previews: readPreviews(storage, isVisible),
    }),
    list: (input: MemoryPageInput) => readPage({ storage, ...input }),
    search: ({ query, conversationId = '' }: { query: string; conversationId?: string }) => {
      const match = memoryMatch({ query, mode: 'search' });
      if (!match) return [];
      const entries = storage.list({ state: 'accepted', match, offset: 0, limit: searchLimit, conversationId });
      storage.touch({ ids: entries.map(({ id }) => id), at: now() });
      return entries;
    },
    digest: ({ query, conversationId = '' }: { query: string; conversationId?: string }) => recall({ storage, query, conversationId, at: now() }),
  };
}

export type Memory = ReturnType<typeof createMemory>;
