import type { BackupRecord } from '@difm/contracts';

const day = 86_400_000;

// Only the scheduler marks automatic archives. Legacy names could be manual,
// so an unmarked file must survive even if its timestamp matches the schedule.
export function expiredBackups(records: readonly BackupRecord[], latest: BackupRecord): string[] {
  const now = Date.parse(latest.createdAt);
  const candidates = records.filter(({ encrypted, id }) => !encrypted && id.endsWith('-automatic.difmbackup'))
    .map(({ id, createdAt }) => ({ id, time: Date.parse(createdAt) }))
    .filter(({ time }) => Number.isFinite(time))
    .sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
  // Pin the just-published copy even if the system clock moved backwards.
  const keep = new Set([latest.id]);
  if (candidates[0] && candidates[0].time > now) keep.add(candidates[0].id);
  for (const age of [1, 2, 5, 14, 30]) {
    const target = now - age * day;
    let distance = Infinity;
    let closest: string | undefined;
    for (const { id, time } of candidates) {
      const gap = Math.abs(time - target);
      if (gap < distance) {
        distance = gap;
        closest = id;
      }
    }
    if (closest) keep.add(closest);
  }
  return candidates.filter(({ id }) => !keep.has(id)).map(({ id }) => id);
}
