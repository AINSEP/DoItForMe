import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { z } from 'zod';
import { backupInterval, type BackupInterval, type BackupSchedule } from '../../contracts/workspace-backup.ts';

const hour = 60 * 60 * 1000;
const intervalMs = { daily: 24 * hour, weekly: 7 * 24 * hour };
const scheduleSchema = z.object({ interval: backupInterval, nextAt: z.iso.datetime().optional(), failed: z.literal(true).optional() });

export async function readBackupSchedule(root: string): Promise<BackupSchedule> {
  try {
    const schedule = scheduleSchema.parse(JSON.parse(await readFile(path.join(root, 'schedule.json'), 'utf8')));
    return schedule.interval !== 'off' && !schedule.nextAt ? { ...schedule, nextAt: new Date().toISOString() } : schedule;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { interval: 'off' };
  }
}

export function nextBackup(interval: BackupInterval, failed?: true): BackupSchedule {
  if (interval === 'off') return { interval };
  return { interval, ...(failed && { failed }), nextAt: new Date(Date.now() + (failed ? hour / 4 : intervalMs[interval])).toISOString() };
}

export function saveBackupSchedule(root: string, data: BackupSchedule) {
  return writeJsonFileAtomicAsync({ filePath: path.join(root, 'schedule.json'), data });
}
