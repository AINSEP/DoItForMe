import { nextOccurrence } from './adapters/cron.js';
import type { Run, RuntimePorts, Schedule, Trigger } from './types.js';

function newRun({ id, scheduleId, trigger, slotAt, startedAt }: {
  id: string; scheduleId: string; trigger: Trigger; slotAt: number | null; startedAt: number;
}): Run {
  return { id, scheduleId, trigger, slotAt, startedAt, status: 'running', finishedAt: null, summary: '', usage: { tokens: 0, costMicros: 0 }, entries: [] };
}

function dueSlot({ schedule, manual, startedAt }: { schedule: Schedule; manual: boolean; startedAt: number }) {
  if (manual) return schedule.timing.kind === 'once'
    ? schedule.enabled && schedule.job.handler === 'run-prompt' ? schedule.nextRunAt ?? undefined : undefined
    : null;
  const slotAt = schedule.nextRunAt;
  return slotAt !== null && slotAt <= startedAt ? slotAt : undefined;
}

export function admit({ ports, schedule, manual, resumedAt, overlap }: {
  ports: RuntimePorts; schedule: Schedule; manual: boolean; resumedAt: number; overlap?: boolean;
}) {
  const { store, now, newId } = ports;
  const result = store.atomic({ work: () => {
    const current = store.get({ id: schedule.id });
    if (!current) return;
    const startedAt = now();
    const slotAt = dueSlot({ schedule: current, manual, startedAt });
    if (slotAt === undefined) return;
    const trigger = manual ? 'manual' : triggerFor({ slotAt, resumedAt });
    const skip = skipReason({ overlap, trigger, catchUp: current.catchUp });
    if (!skip && store.running(current)) return;
    if (slotAt !== null) {
      const claimed = store.claimSlot({ scheduleId: current.id, slotAt });
      advance({ store, schedule: current, startedAt });
      if (!claimed) return null;
    }
    const run = newRun({ id: newId(), scheduleId: current.id, trigger, slotAt, startedAt });
    if (skip) Object.assign(run, { status: 'skipped', finishedAt: startedAt, summary: skip });
    store.begin({ run, scheduleName: current.name });
    return { run, schedule: current };
  } });
  if (result === null) ports.changed();
  return result ?? undefined;
}

function triggerFor({ slotAt, resumedAt }: { slotAt: number | null; resumedAt: number }): Trigger {
  if (slotAt === null) return 'manual';
  return slotAt < resumedAt ? 'catch-up' : 'cron';
}

function skipReason({ overlap, trigger, catchUp }: { overlap?: boolean; trigger: Trigger; catchUp: boolean }) {
  if (overlap) return 'A previous run was still active. Overlapping occurrences were skipped.';
  if (trigger === 'catch-up' && !catchUp) return 'This schedule is set to skip missed runs.';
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
