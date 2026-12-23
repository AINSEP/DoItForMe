import { readFile } from 'node:fs/promises';
import type { ChatFailureReporter } from '@difm/contracts';
import { bindOutgoingFiles } from '@difm/messaging-notify/tools';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import type { DesktopLibrary } from './library-resources.ts';

/** The message attachment rules, for a bundled plugin tool that takes Library files. */
export function bindPluginFiles({ report, ...ports }: Parameters<typeof bindMessageFiles>[0] & { report?: ChatFailureReporter }) {
  return bindOutgoingFiles(bindMessageFiles(ports), report);
}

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
