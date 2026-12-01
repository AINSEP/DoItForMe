import type { MemoryDraft, MemoryPage, MemoryPageInput } from '@difm/memory/model';

export const MEMORY_CHANNELS = {
  list: 'difm:memory:list',
  mutate: 'difm:memory:mutate',
  changed: 'difm:memory:changed',
} as const;

export type MemoryMutation =
  | ({ action: 'create' } & MemoryDraft)
  | ({ action: 'edit'; id: string } & MemoryDraft)
  | { action: 'pin'; id: string; pinned: boolean }
  | { action: 'decide'; id: string; accept: boolean }
  | { action: 'delete'; id: string };

export interface MemoryBridge {
  list(input: MemoryPageInput): Promise<MemoryPage>;
  mutate(input: MemoryMutation): Promise<void>;
  onChanged(input: { listener: () => void }): () => void;
}
