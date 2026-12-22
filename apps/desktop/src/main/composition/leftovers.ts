/** A crash or force quit skips the cleanup that removes these working folders, so the next start does. */
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { chatImagesPrefix } from '@difm/chat/adapters';
import { computerMcpPrefix, runtimeDownloadPrefix, runtimesFolder } from '@difm/extensions/adapters';

async function removeFolders({ parent, prefix }: { parent: string; prefix: string }) {
  const entries = await readdir(parent, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  await Promise.all(entries.filter((entry) => entry.isDirectory() && entry.name.startsWith(prefix))
    .map((entry) => rm(path.join(parent, entry.name), { recursive: true, force: true })));
}

/** Call only before services start, while this process holds the profile lease. A failure never blocks startup. */
export async function removeLeftoverWorkFolders({ userData, report }: { userData: string; report?: (failure: { operation: string; error: unknown }) => unknown }) {
  await removeAll({ userData }).catch((error: unknown) => report?.({ operation: 'desktop.leftovers', error }));
}

async function removeAll({ userData }: { userData: string }) {
  await removeFolders({ parent: userData, prefix: chatImagesPrefix });
  await removeFolders({ parent: userData, prefix: computerMcpPrefix });
  await removeFolders({ parent: path.join(userData, runtimesFolder), prefix: runtimeDownloadPrefix });
}
