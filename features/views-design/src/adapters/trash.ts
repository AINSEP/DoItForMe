import type { DatabaseSync } from 'node:sqlite';
import type { TrashActor } from '@difm/contracts';
import type { ViewFailure } from '../core/ports.ts';

export interface ViewTrash {
  initialize(db: DatabaseSync): void;
  live(collection: 'designBoard' | 'view', recordId: string): string;
  move(collection: 'designBoard' | 'view', ids: string[], actor: TrashActor): void;
  idFor(collection: 'view', recordId: string): string | undefined;
  restore(ids: string[], actor: TrashActor['actor']): { failed: { message: string }[] };
  registerBoards(input: { changed: () => void; beforePurge: (id: string) => void }): void;
  report?: ViewFailure;
}
