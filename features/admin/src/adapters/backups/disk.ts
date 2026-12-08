import { chmod, lstat, open, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';

export async function syncFile(file: string) {
  const handle = await open(file, 'r+');
  try { await handle.sync(); } finally { await handle.close(); }
}

export async function syncDirectory(directory: string) {
  if (process.platform === 'win32') return;
  try {
    const handle = await open(directory, 'r');
    try { await handle.sync(); } finally { await handle.close(); }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (!['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM', 'EACCES'].includes(code ?? '')) throw error;
  }
}

export async function moveWorkspacePath(source: string, target: string) {
  await rename(source, target);
  const parents = new Set([path.dirname(source), path.dirname(target)]);
  for (const directory of parents) await syncDirectory(directory);
}

async function unfreezeDirectories(directory: string) {
  const info = await lstat(directory);
  if (!info.isDirectory()) return;
  if (!(info.mode & 0o200)) await chmod(directory, info.mode | 0o700);
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) await unfreezeDirectories(path.join(directory, entry.name));
  }
}

export async function removeReplacedWorkspace(directory: string) {
  // The plugin lifecycle freezes installed package directories after publication.
  if (process.platform !== 'win32') await unfreezeDirectories(directory);
  await rm(directory, { recursive: true, force: true });
}

export async function optionalPathInfo(file: string) {
  try { return await lstat(file); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return undefined;
  }
}
