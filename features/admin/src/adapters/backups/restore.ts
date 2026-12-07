import { mkdir, readFile, readdir, rm, lstat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { moveWorkspacePath, removeReplacedWorkspace, syncDirectory, syncFile } from './disk.ts';
import type { AdminFailure } from '../../core/ports.ts';
import { databaseNames, directoryNames, keyNames } from './archive.ts';

const backupsRoot = (userData: string) => path.join(userData, 'workspace-backups');
export const restorePaths = (userData: string) => {
  const root = backupsRoot(userData);
  return { root, pending: path.join(root, 'pending'), promoting: path.join(root, 'promoting'), committed: path.join(root, 'committed') };
};

async function pathInfo(file: string) {
  return lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
}

export async function exists(file: string) {
  return Boolean(await pathInfo(file));
}

const restorePlan = z.strictObject({ keys: z.array(z.enum(keyNames)).max(keyNames.length) });
const directoryTargets = new Set<string>(directoryNames);

export async function publishRestore({ target, pending }: { target: string; pending: string }) {
  for (const name of directoryNames) await mkdir(path.join(target, name), { recursive: true, mode: 0o700 });
  await syncStage(target);
  const marker = path.join(target, '.verified');
  const keys = (await readdir(target)).filter((name) => (keyNames as readonly string[]).includes(name));
  await writeFile(marker, JSON.stringify({ keys }), { flag: 'wx', mode: 0o600 });
  await syncFile(marker);
  await syncDirectory(target);
  await moveWorkspacePath(target, pending);
}

async function syncStage(directory: string) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) await syncStage(path.join(directory, entry.name));
  }
  await syncDirectory(directory);
}

function targets() {
  return [
    ...databaseNames.flatMap((name) => [name, name + '-wal', name + '-shm', name + '-journal']),
    ...directoryNames, ...keyNames,
  ];
}

async function saveLive({ name, live, previous }: { name: string; live: string; previous: string }) {
  const saved = path.join(previous, name);
  if (await exists(saved)) return;
  // A marker for absent paths lets recovery distinguish an untouched path from one already promoted.
  const absent = path.join(previous, name + '.absent');
  if (await exists(absent)) return;
  if (await exists(live)) await moveWorkspacePath(live, saved);
  else {
    await writeFile(absent, '', { flag: 'wx', mode: 0o600 });
    await syncFile(absent);
    await syncDirectory(previous);
  }
}

async function checkPromotionFiles({ names, userData, promoting, previous }: {
  names: string[]; userData: string; promoting: string; previous: string;
}) {
  for (const name of names) {
    let info = await pathInfo(path.join(promoting, name));
    if (!info && (await exists(path.join(previous, name)) || await exists(path.join(previous, name + '.absent')))) {
      info = await pathInfo(path.join(userData, name));
    }
    if (!info || !(directoryTargets.has(name) ? info.isDirectory() : info.isFile())) {
      throw new Error('The staged workspace is incomplete.');
    }
  }
}

async function promote({ userData, promoting, committed }: { userData: string; promoting: string; committed: string }) {
  const { keys } = restorePlan.parse(JSON.parse(await readFile(path.join(promoting, '.verified'), 'utf8')));
  const previous = path.join(promoting, '.previous');
  await mkdir(previous, { recursive: true, mode: 0o700 });
  await syncDirectory(promoting);
  await checkPromotionFiles({ names: [...databaseNames, ...directoryNames, ...keys], userData, promoting, previous });
  const selectedKeys = new Set<string>(keys);
  for (const name of targets()) {
    if ((keyNames as readonly string[]).includes(name) && !selectedKeys.has(name)) continue;
    const live = path.join(userData, name);
    const staged = path.join(promoting, name);
    await saveLive({ name, live, previous });
    if (await exists(staged)) await moveWorkspacePath(staged, live);
  }
  // Retain the replaced data through the final rename. Restart can finish any interrupted promotion.
  await moveWorkspacePath(promoting, committed);
}

async function rollback({ userData, promoting, pending }: { userData: string; promoting: string; pending: string }) {
  const previous = path.join(promoting, '.previous');
  for (const name of targets().reverse()) {
    const saved = path.join(previous, name);
    const staged = path.join(promoting, name);
    const live = path.join(userData, name);
    const wasPresent = await exists(saved);
    if (!wasPresent && !(await exists(path.join(previous, name + '.absent')))) continue;
    if (!(await exists(staged)) && await exists(live)) await moveWorkspacePath(live, staged);
    if (wasPresent) await moveWorkspacePath(saved, live);
  }
  await rm(previous, { recursive: true, force: true });
  await moveWorkspacePath(promoting, pending);
}

async function applyPendingRestore({ userData, pending, promoting, committed, report }: ReturnType<typeof restorePaths> & { userData: string; report?: AdminFailure }) {
  if (await exists(pending) && !(await exists(path.join(pending, '.restore-failed')))) {
    await moveWorkspacePath(pending, promoting);
  }
  if (!(await exists(promoting))) return;
  try { await promote({ userData, promoting, committed }); }
  catch (error) {
    if (await exists(committed)) throw error;
    report?.({ operation: 'admin.backup.rollback', error });
    await rollback({ userData, promoting, pending });
    await writeFile(path.join(pending, '.restore-failed'), '', { mode: 0o600 });
    return;
  }
  await removeReplacedWorkspace(committed);
}

export async function recoverWorkspaceRestore(userData: string, report?: AdminFailure) {
  const paths = restorePaths(userData);
  const { root, committed } = paths;
  if (!(await exists(root))) return;
  if (!(await lstat(root)).isDirectory()) throw new Error('The backup folder is invalid.');
  if (await exists(committed)) await removeReplacedWorkspace(committed);
  await applyPendingRestore({ ...paths, userData, report });
  for (const name of await readdir(root)) {
    if (name.startsWith('.work-') || name.startsWith('.cancelled-')) await rm(path.join(root, name), { recursive: true, force: true });
  }
}
