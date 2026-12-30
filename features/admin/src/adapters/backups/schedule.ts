import { exists } from './restore.ts';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { z } from 'zod';
import { backupInterval, backupRetention, defaultBackupRetention, type BackupInterval, type BackupRetention, type BackupSchedule, type BackupScheduleUpdate } from '@difm/contracts';

const hour = 60 * 60 * 1000;
const intervalMs = { daily: 24 * hour, weekly: 7 * 24 * hour };
const scheduleSchema = z.object({ interval: backupInterval, nextAt: z.iso.datetime().optional(),
  failed: z.literal(true).optional(), retention: backupRetention.default(defaultBackupRetention) });
type StoredSchedule = BackupSchedule & { retention: BackupRetention };

export async function readBackupSchedule(root: string): Promise<StoredSchedule> {
  try {
    const schedule = scheduleSchema.parse(JSON.parse(await readFile(path.join(root, 'schedule.json'), 'utf8')));
    return schedule.interval !== 'off' && !schedule.nextAt ? { ...schedule, nextAt: new Date().toISOString() } : schedule;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { interval: 'off', retention: defaultBackupRetention };
  }
}

export function nextBackup(interval: BackupInterval, failed?: true): BackupSchedule {
  if (interval === 'off') return { interval };
  return { interval, ...(failed && { failed }), nextAt: new Date(Date.now() + (failed ? hour / 4 : intervalMs[interval])).toISOString() };
}

export function updateBackupSchedule(current: StoredSchedule, input: BackupInterval | BackupScheduleUpdate): StoredSchedule {
  const { interval, retention } = typeof input === 'string' ? { interval: input, retention: undefined } : input;
  return { ...(interval === undefined ? current : nextBackup(interval)), retention: { ...current.retention, ...retention } };
}

export function saveBackupSchedule(root: string, data: BackupSchedule & { retention?: BackupRetention }) {
  return writeJsonFileAtomicAsync({ filePath: path.join(root, 'schedule.json'), data });
}

export type BackupConditions = () => { idleSeconds: number; onBattery: boolean };

export async function canStartAutomaticBackup(pending: string, conditions?: BackupConditions) {
  // Leave nextAt untouched on deferral so the minute poll retries without
  // treating normal user activity or battery power as a failed backup.
  if (!conditions || await exists(pending)) return false;
  const { idleSeconds, onBattery } = conditions();
  return idleSeconds >= 3 * 60 && !onBattery;
}
