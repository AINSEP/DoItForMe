import { nextOccurrence } from './adapters/cron.js';
import type { Run, RuntimePorts, Schedule, Trigger } from './types.js';

function newRun({ id, scheduleId, trigger, slotAt, startedAt }: {
  id: string; scheduleId: string; trigger: Trigger; slotAt: number | null; startedAt: number;
}): Run {
  return { id, scheduleId, trigger, slotAt, startedAt, status: 'running', finishedAt: null, summary: '', usage: { tokens: 0, costMicros: 0 }, entries: [] };
}

export function admit({ ports, schedule, manual, openedAt, overlap }: {
  ports: RuntimePorts; schedule: Schedule; manual: boolean; openedAt: number; overlap?: boolean;
}) {
  const { store, now, newId } = ports;
  return store.atomic({ work: () => {
    const current = store.get({ id: schedule.id });
    if (!current || (manual && current.timing.kind === 'once')) return;
    const startedAt = now();
    const slotAt = manual ? null : current.nextRunAt;
    if (!manual && (slotAt === null || slotAt > startedAt)) return;
    const trigger = triggerFor({ slotAt, openedAt });
    const skip = skipReason({ overlap, trigger, catchUp: current.catchUp });
    if (!skip && store.running(current)) return;
    const run = newRun({ id: newId(), scheduleId: current.id, trigger, slotAt, startedAt });
    if (slotAt !== null) advance({ store, schedule: current, startedAt });
    if (skip) Object.assign(run, { status: 'skipped', finishedAt: startedAt, summary: skip });
    store.begin({ run, scheduleName: current.name });
    return { run, schedule: current };
  } });
}

function triggerFor({ slotAt, openedAt }: { slotAt: number | null; openedAt: number }): Trigger {
  if (slotAt === null) return 'manual';
  return slotAt < openedAt ? 'catch-up' : 'cron';
}

function skipReason({ overlap, trigger, catchUp }: { overlap?: boolean; trigger: Trigger; catchUp: boolean }) {
  if (overlap) return 'A previous run was still active. Overlapping occurrences were skipped.';
  if (trigger === 'catch-up' && !catchUp) return 'Missed occurrences were skipped by this schedule’s launch policy.';
  return undefined;
}

function advance({ store, schedule, startedAt }: { store: RuntimePorts['store']; schedule: Schedule; startedAt: number }) {
  if (schedule.timing.kind === 'once') {
    store.put({ schedule: { ...schedule, enabled: false, nextRunAt: null } });
    return;
  }
  const nextRunAt = nextOccurrence({ ...schedule, after: startedAt });
  store.put({ schedule: { ...schedule, nextRunAt } });
}
