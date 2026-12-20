import type { AutomaticBackupInterval, BackupRecord, BackupRetention } from '@difm/contracts';

// Only the scheduler marks automatic archives. Legacy names could be manual,
// so an unmarked file must survive even if its timestamp matches the schedule.
function expiredForInterval(records: readonly BackupRecord[], latest: BackupRecord, interval: AutomaticBackupInterval, limit: number) {
  return records.filter(({ encrypted, id }) => !encrypted && id.endsWith(`-automatic-${interval}.difmbackup`))
    // Pin the just-published copy even if the system clock moved backwards.
    .sort((a, b) => Number(b.id === latest.id) - Number(a.id === latest.id)
      || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
    .slice(limit)
    .map(({ id }) => id);
}

export function expiredBackups(records: readonly BackupRecord[], latest: BackupRecord, retention: BackupRetention): string[] {
  // Older archives have no cadence marker, so their frequency cannot be recovered safely.
  return [
    ...expiredForInterval(records, latest, 'daily', retention.daily),
    ...expiredForInterval(records, latest, 'weekly', retention.weekly),
  ];
}
