import { readFile } from 'node:fs/promises';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import type { DesktopLibrary } from './library-resources.ts';

export function bindMessageFiles({ library: { library, files }, scopeOf }: {
  library: DesktopLibrary; scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  return {
    item: (id: string) => library.get({ id }),
    granted: (runId: string) => {
      const scope = scopeOf({ runId });
      return [...(scope?.approvedFileIds ?? []), ...(scope?.activeFileIds ?? []), ...(scope?.attachedFileIds ?? [])];
    },
    read: async (id: string) => {
      const item = library.get({ id });
      return item && readFile(files.blobPath(item));
    },
  };
}
