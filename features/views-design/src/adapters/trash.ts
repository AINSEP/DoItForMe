import type { DatabaseSync } from 'node:sqlite';
import type { ViewFailure } from '../core/ports.ts';

type Actor = { actor: 'user' | 'agent' | 'system'; turn?: string; operationId?: string };
export interface ViewTrash {
  initialize(db: DatabaseSync): void;
  live(collection: 'designBoard' | 'view', recordId: string): string;
  move(collection: 'designBoard' | 'view', ids: string[], actor: Actor): void;
  idFor(collection: 'view', recordId: string): string | undefined;
  restore(ids: string[], actor: Actor['actor']): { failed: { message: string }[] };
  registerBoards(input: { changed: () => void; beforePurge: (id: string) => void }): void;
  report?: ViewFailure;
}
