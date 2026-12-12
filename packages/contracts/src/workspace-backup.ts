import { z } from 'zod';

export const backupChannels = {
  list: 'difm:backup:list',
  create: 'difm:backup:create',
  schedule: 'difm:backup:schedule',
  download: 'difm:backup:download',
  restore: 'difm:backup:restore',
  cancelRestore: 'difm:backup:cancel-restore',
  changed: 'difm:backup:changed',
} as const;

export const maxBackupBytes = 32 * 1024 ** 3;
export const backupId = z.string().regex(/^difm-\d{8}T\d{9}Z-[0-9a-f]{8}(?:-encrypted|-automatic)?\.difmbackup$/u);
const passphrase = z.string().min(12).max(1024);
export const backupCreate = z.strictObject({ passphrase: passphrase.optional() });
export const backupRestore = backupCreate.extend({ id: backupId.optional() });
export const backupInterval = z.enum(['off', 'daily', 'weekly']);

export type BackupInterval = z.infer<typeof backupInterval>;
export type BackupSchedule = { interval: BackupInterval; nextAt?: string; failed?: true };
export type BackupRecord = { id: string; createdAt: string; bytes: number; encrypted: boolean };
export type BackupIndex = { backups: BackupRecord[]; schedule: BackupSchedule; pendingRestore: boolean; restoreFailed: boolean };

export interface BackupBridge {
  list: () => Promise<BackupIndex>;
  create: (input: z.infer<typeof backupCreate>) => Promise<BackupRecord>;
  schedule: (input: BackupInterval) => Promise<void>;
  download: (input: { id: string }) => Promise<boolean>;
  restore: (input: z.infer<typeof backupRestore>) => Promise<boolean>;
  cancelRestore: () => Promise<void>;
  onChanged: (input: { listener: () => void }) => () => void;
}
