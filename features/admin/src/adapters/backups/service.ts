import { once } from 'node:events';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { backupId, maxBackupBytes, type AutomaticBackupInterval, type BackupIndex, type BackupRecord } from '@difm/contracts';
import { backupFileName, verifyArchive } from './archive.ts';
import type { CaptureInput } from './capture-worker.ts';
import { moveWorkspacePath, syncFile } from './disk.ts';
import { decryptArchive } from './encryption.ts';
import { exists, publishRestore, restorePaths } from './restore.ts';
import { expiredBackups } from './retention.ts';
import { canStartAutomaticBackup, type BackupConditions, nextBackup, readBackupSchedule, saveBackupSchedule, updateBackupSchedule } from './schedule.ts';
import { verifyWorkspace } from './snapshot.ts';

import type { AdminFailure, BackupPort } from '../../core/index.ts';

type Context = { userData: string; env: NodeJS.ProcessEnv };
type BackupPorts = Context & { backupConditions?: BackupConditions; changed: () => void; report?: AdminFailure };

async function fileRecord(root: string, id: string): Promise<BackupRecord> {
  const info = await lstat(path.join(root, backupId.parse(id)));
  if (!info.isFile()) throw new Error('That backup is unavailable.');
  const createdAt = id.replace(/^difm-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})Z-.*$/u, '$1-$2-$3T$4:$5:$6.$7Z');
  return { id, bytes: info.size, createdAt, encrypted: id.endsWith('-encrypted.difmbackup') };
}

async function captureInWorker(input: CaptureInput) {
  // SQLite integrity scans and VACUUM are synchronous, even after the async page copy.
  const entry = import.meta.url.endsWith('.ts')
    ? new URL('./capture-worker.ts', import.meta.url)
    : new URL('./capture-worker.js', import.meta.url);
  const worker = new Worker(entry, { workerData: input });
  const [code] = await once(worker, 'exit').catch(async (error: unknown) => {
    await worker.terminate();
    throw error;
  });
  if (code !== 0) throw new Error(`The backup worker exited with code ${code}.`);
}

async function createArchive({ userData, env }: Context, root: string, staging: string, automatic?: AutomaticBackupInterval, passphrase?: string) {
  const createdAt = new Date().toISOString();
  const includesSecrets = passphrase !== undefined;
  const output = path.join(staging, includesSecrets ? 'encrypted' : 'workspace');
  await captureInWorker({ userData, env, staging, createdAt, output, passphrase });
  const id = backupFileName(createdAt, includesSecrets, automatic);
  await syncFile(output);
  await moveWorkspacePath(output, path.join(root, id));
  return fileRecord(root, id);
}

async function stageArchive({ source, work, passphrase, pending, ...ports }: Context & {
  source: string; work: string; passphrase?: string; pending: string;
}) {
  const info = await lstat(source);
  if (!info.isFile() || info.size > maxBackupBytes) throw new Error('Choose a regular workspace backup file up to 32 GiB.');
  const privateCopy = path.join(work, 'archive');
  const decoded = path.join(work, 'decoded');
  const target = path.join(work, 'staged');
  await copyFile(source, privateCopy, constants.COPYFILE_EXCL);
  const encrypted = await decryptArchive(privateCopy, decoded, passphrase);
  await mkdir(target, { mode: 0o700 });
  const { entries } = await verifyArchive({ source: encrypted ? decoded : privateCopy, target, encrypted });
  await verifyWorkspace({ root: target, entries, encrypted, ...ports, prepareRestore: true });
  await publishRestore({ target, pending });
}

async function listBackups(root: string, pending: string): Promise<BackupIndex> {
  const names = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isFile() && backupId.safeParse(entry.name).success);
  const backups = await Promise.all(names.map(({ name }) => fileRecord(root, name)));
  backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const { retention, ...schedule } = await readBackupSchedule(root);
  return {
    backups, schedule, retention, pendingRestore: await exists(pending),
    restoreFailed: await exists(path.join(pending, '.restore-failed')),
  };
}

function exclusiveWork(report?: AdminFailure) {
  let active: Promise<unknown> | undefined;
  let closing = false;
  return {
    busy: () => Boolean(active),
    run: async <T,>(work: () => Promise<T>) => {
      if (closing || active) throw new Error('A backup or restore is already in progress.');
      const operation = work();
      active = operation;
      try { return await operation; } finally { active = undefined; }
    },
    close: async () => {
      closing = true;
      await active?.catch((error: unknown) => report?.({ operation: 'admin.backup.close', error }));
    },
  };
}

async function inWorkingDirectory<T>(root: string, work: (directory: string) => Promise<T>) {
  const directory = await mkdtemp(path.join(root, '.work-'));
  try { return await work(directory); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

async function pruneBackups(root: string, pending: string, latest: BackupRecord) {
  const index = await listBackups(root, pending);
  if (index.pendingRestore) return;
  for (const id of expiredBackups(index.backups, latest, index.retention)) {
    if (await exists(pending)) return;
    await rm(path.join(root, id));
  }
}

function startAutomaticBackups({ root, pending, create, work, backupConditions, changed, report }: {
  root: string; pending: string; create: (interval: AutomaticBackupInterval) => Promise<BackupRecord>; work: ReturnType<typeof exclusiveWork>;
  backupConditions?: BackupConditions; changed: () => void; report?: AdminFailure;
}) {
  const tick = async () => {
    if (work.busy()) return;
    const { nextAt } = await readBackupSchedule(root);
    if (!nextAt || Date.parse(nextAt) > Date.now() || work.busy()) return;
    await work.run(async () => {
      const { interval, nextAt, retention } = await readBackupSchedule(root);
      if (interval === 'off' || !nextAt || Date.parse(nextAt) > Date.now()) return;
      if (!await canStartAutomaticBackup(pending, backupConditions)) return;
      const latest = await create(interval).catch((error: unknown) => {
        report?.({ operation: 'admin.backup.automatic', error });
        return undefined;
      });
      await saveBackupSchedule(root, { ...nextBackup(interval, latest ? undefined : true), retention });
      // Cleanup errors must not turn a verified, published backup into a failed run.
      if (latest) await pruneBackups(root, pending, latest).catch((error: unknown) => {
        report?.({ operation: 'admin.backup.retention', error });
      });
      changed();
    });
  };
  const check = () => { void tick().catch((error: unknown) => report?.({ operation: 'admin.backup.schedule', error })); };
  const timer = setInterval(check, 60_000);
  timer.unref();
  check();
  return () => clearInterval(timer);
}

export async function startWorkspaceBackups(ports: BackupPorts): Promise<BackupPort & { close(): Promise<void> }> {
  const { root, pending } = restorePaths(ports.userData);
  // Older workspaces with backups off may have a directory but no schedule.
  // Seed only a new directory so an upgrade preserves that choice.
  const created = await mkdir(root, { recursive: true, mode: 0o700 });
  if (created) await saveBackupSchedule(root, nextBackup('daily'));
  const work = exclusiveWork(ports.report);
  const create = (automatic?: AutomaticBackupInterval, passphrase?: string) => inWorkingDirectory(root, (staging) => createArchive(ports, root, staging, automatic, passphrase));
  const stop = startAutomaticBackups({ ...ports, root, pending, work, create });
  return {
    list: () => listBackups(root, pending),
    create: (passphrase?: string) => work.run(async () => {
      const record = await create(undefined, passphrase);
      ports.changed();
      return record;
    }),
    schedule: (input) => work.run(async () => {
      await saveBackupSchedule(root, updateBackupSchedule(await readBackupSchedule(root), input));
      ports.changed();
    }),
    download: async (id: string, target: string) => {
      await fileRecord(root, id);
      await copyFile(path.join(root, id), target, constants.COPYFILE_EXCL);
    },
    restore: (input: { id?: string; file?: string; passphrase?: string }) => work.run(async () => {
      if (await exists(pending)) throw new Error('Cancel the staged restore before starting another.');
      const source = input.id ? path.join(root, backupId.parse(input.id)) : input.file;
      if (!source) return false;
      await inWorkingDirectory(root, (directory) => stageArchive({ ...ports, source, work: directory, passphrase: input.passphrase, pending }));
      ports.changed();
      return true;
    }),
    cancelRestore: () => work.run(async () => {
      if (await exists(pending)) {
        const discarded = await mkdtemp(path.join(root, '.cancelled-'));
        await moveWorkspacePath(pending, path.join(discarded, 'staged'));
        await rm(discarded, { recursive: true, force: true });
        ports.changed();
      }
    }),
    close: async () => { stop(); await work.close(); },
  };
}
