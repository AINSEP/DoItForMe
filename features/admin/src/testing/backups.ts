import { equal, rejects } from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultBackupRetention, type BackupRecord } from '@difm/contracts';
import type { BackupPort } from '../core/ports.ts';
import { backupFileName } from '../adapters/backups/archive.ts';
import { startWorkspaceBackups } from '../adapters/backups/service.ts';
import { nextBackup, updateBackupSchedule } from '../adapters/backups/schedule.ts';

const passKey = (passphrase: string | undefined) => passphrase === undefined ? undefined
  : createHash('sha256').update(passphrase).digest('hex');

/** A stateful double for UI tests. It models staging and encryption access, not archive bytes or OS writes. */
export function createMemoryBackups(): BackupPort {
  const backups = new Map<string, { record: BackupRecord; key?: string }>();
  const downloads = new Map<string, { record: BackupRecord; key?: string }>();
  let settings: ReturnType<typeof updateBackupSchedule> = { ...nextBackup('daily'), retention: { ...defaultBackupRetention } };
  let pendingRestore = false;
  const find = (id: string) => {
    const saved = backups.get(id);
    if (!saved) throw new Error('That backup is unavailable.');
    return saved;
  };
  return {
    list: async () => {
      const { retention, ...schedule } = settings;
      return structuredClone({ backups: [...backups.values()].reverse().map(({ record }) => record),
        schedule, retention, pendingRestore, restoreFailed: false });
    },
    create: async (passphrase) => {
      const createdAt = new Date().toISOString();
      const encrypted = passphrase !== undefined;
      const record = { id: backupFileName(createdAt, encrypted), createdAt, bytes: 1, encrypted };
      backups.set(record.id, { record, key: passKey(passphrase) });
      return { ...record };
    },
    schedule: async (input) => { settings = updateBackupSchedule(settings, input); },
    download: async (id, target) => {
      if (downloads.has(target)) throw new Error('That path already exists.');
      downloads.set(target, find(id));
    },
    restore: async ({ id, file, passphrase }) => {
      if (pendingRestore) throw new Error('Cancel the staged restore before starting another.');
      if (!id && !file) return false;
      const archive = id ? find(id) : downloads.get(file!);
      if (!archive || (archive.record.encrypted && archive.key !== passKey(passphrase))) throw new Error('Could not open backup.');
      pendingRestore = true;
      return true;
    },
    cancelRestore: async () => { pendingRestore = false; },
  };
}

/** Run the actual filesystem archive adapter against fresh, disposable SQLite files. */
export async function createSqliteBackupFixture() {
  const userData = await mkdtemp(join(tmpdir(), 'difm-admin-backup-'));
  const cleanup = () => rm(userData, { recursive: true, force: true });
  try {
    for (const [name, schema] of [
      ['app.db', 'CREATE TABLE app_settings (id TEXT); CREATE TABLE library_items (sha256 TEXT, size INTEGER); CREATE TABLE plugin_installs (id TEXT, payload TEXT);'],
      ['chats.db', 'CREATE TABLE ai_chats (id TEXT); CREATE TABLE ai_chat_messages (id TEXT);'],
    ] as const) {
      const db = new DatabaseSync(join(userData, name));
      try { db.exec(schema); } finally { db.close(); }
    }
    const backups = await startWorkspaceBackups({ userData, env: {}, changed: () => {} });
    return { backups, userData, close: async () => { try { await backups.close(); } finally { await cleanup(); } } };
  } catch (error) { await cleanup(); throw error; }
}

export async function runBackupPortContractTests(factory: () => Promise<{ backups: BackupPort; close?: () => Promise<void> }> | {
  backups: BackupPort; close?: () => Promise<void>;
}) {
  const { backups, close } = await factory();
  const passphrase = 'fixture-' + randomUUID();
  try {
    equal((await backups.list()).backups.length, 0);
    const local = await backups.create();
    const encrypted = await backups.create(passphrase);
    equal(local.encrypted, false);
    equal(encrypted.encrypted, true);
    equal((await backups.list()).backups.length, 2);
    await rejects(backups.restore({ id: encrypted.id, passphrase: 'fixture-wrong-passphrase' }));
    equal((await backups.list()).pendingRestore, false);
    equal(await backups.restore({ id: encrypted.id, passphrase }), true);
    await rejects(backups.restore({ id: local.id }));
    await backups.cancelRestore();
    equal((await backups.list()).pendingRestore, false);
    await backups.schedule('weekly');
    equal((await backups.list()).schedule.interval, 'weekly');
  } finally { await close?.(); }
}
