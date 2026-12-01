export const memoryKinds = ['fact', 'preference', 'instruction'] as const;
export const memoryTextLimit = 500;
export const memoryQueryLimit = 240;
export const memoryPageSize = 20;
export type MemoryKind = typeof memoryKinds[number];
export type MemoryState = 'accepted' | 'candidate';

export type MemoryDraft = { text: string; kind: MemoryKind };
export type MemoryEntry = MemoryDraft & {
  id: string;
  state: MemoryState;
  pinned: boolean;
  source: 'user' | 'assistant';
  sourceRunId: string | null;
  createdAt: number;
  usedAt: number | null;
};

export type MemoryPageInput = { state: MemoryState; query: string; offset: number };
export type MemoryPage = { entries: MemoryEntry[]; nextOffset: number | null };

export interface MemoryStorage {
  insert(input: MemoryEntry): 'saved' | 'duplicate' | 'full';
  edit(input: MemoryDraft & { id: string }): 'saved' | 'missing' | 'duplicate';
  pin(input: { id: string; pinned: boolean }): boolean;
  decide(input: { id: string; accept: boolean }): boolean;
  delete(input: { id: string }): boolean;
  list(input: { state: MemoryState; match: string; limit: number; offset: number }): MemoryEntry[];
  pinned(input: { limit: number }): MemoryEntry[];
  unpinned(input: { match: string; limit: number }): MemoryEntry[];
  touch(input: { ids: string[]; at: number }): void;
}
