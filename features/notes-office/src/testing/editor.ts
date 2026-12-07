import type { DraftRevision, LiveEditorRead } from '@difm/contracts';

export function createOfficeEditorDouble(initial?: DraftRevision) {
  let revision = initial;
  const reads: LiveEditorRead[] = [];
  return {
    reads,
    set: (next: DraftRevision | undefined) => { revision = next; },
    read: async (request: LiveEditorRead, signal: AbortSignal) => {
      signal.throwIfAborted();
      reads.push(request);
      return revision;
    },
  };
}
