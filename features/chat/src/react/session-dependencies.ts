import { reportRendererFailure } from './failures.js';
import { pruneQueues } from './queue-storage.js';

export interface SessionDependencies {
  active: { read(): string | null; write(id: string): void };
  newId(): string;
  pruneQueues: typeof pruneQueues;
  report(error: unknown, operation: string): void;
}

export const browserSession: SessionDependencies = {
  active: {
    read: () => sessionStorage.getItem('difm-active-chat'),
    write: id => sessionStorage.setItem('difm-active-chat', id),
  },
  newId: () => crypto.randomUUID(),
  pruneQueues,
  report: reportRendererFailure,
};

export function preference<T>(deps: SessionDependencies, work: () => T) {
  try { return work(); }
  catch (error) { deps.report(error, 'Active chat preference'); return undefined; }
}
