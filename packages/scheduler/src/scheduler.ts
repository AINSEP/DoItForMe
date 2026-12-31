import { nextOccurrence } from './adapters/cron.js';
import { admit } from './admission.js';
import { startExecution } from './execution.js';
import type { Run, RuntimePorts, Schedule, ScheduleInput } from './types.js';

type Active = { controller: AbortController; settled: Promise<unknown> };
const concurrency = 4;

function validate({ input }: { input: ScheduleInput }) {
  const { name, limits, job } = input;
  if (!name.trim() || name.length > 120) throw new Error('Enter a schedule name up to 120 characters.');
  for (const [value, max] of [[limits.timeMs, 600_000], [limits.tokens, 100_000], [limits.costMicros, 1_000_000]] as const) {
    if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new Error('Invalid runtime, token, or cost limit.');
  }
  if (limits.timeMs === 0) throw new Error('Set a positive time limit.');
  if (!job.handler.trim()) throw new Error('Choose a registered job.');
}

function sameOnceSlot(input: ScheduleInput, previous: Schedule | undefined) {
  return previous?.timing.kind === 'once' && input.timing.kind === 'once' && previous.timing.at === input.timing.at;
}

function rejectUsedSlot(input: ScheduleInput, previous: Schedule | undefined) {
  if (previous?.enabled === false && previous.lastRunAt !== null && sameOnceSlot(input, previous)) {
    throw new Error('Choose a new future time to re-enable this one-time schedule.');
  }
}

function validateOnceDate({ input, previous, now, next }: { input: ScheduleInput; previous?: Schedule; now: number; next: number }) {
  if (input.timing.kind !== 'once' || !input.enabled) return;
  rejectUsedSlot(input, previous);
  if (next > now) return;
  const label = input.job.handler === 'reminder' ? 'reminder' : 'one-time job';
  if (!sameOnceSlot(input, previous)) throw new Error(`Choose a future time for this ${label}.`);
  if (!previous?.enabled) throw new Error(`Choose a future time to re-enable this ${label}.`);
}

function nextFor({ input, previous, now }: { input: ScheduleInput; previous?: Schedule; now: number }) {
  const next = nextOccurrence({ ...input, after: now });
  validateOnceDate({ input, previous, now, next });
  if (!input.enabled) return null;
  if (!previous?.enabled || previous.timezone !== input.timezone) return next;
  return JSON.stringify(previous.timing) === JSON.stringify(input.timing) ? previous.nextRunAt : next;
}

function requireSchedule({ store, id }: { store: RuntimePorts['store']; id: string }) {
  const schedule = store.get({ id });
  if (!schedule) throw new Error('This schedule is unavailable.');
  return schedule;
}

function bindRecords({ ports, changed, abort }: {
  ports: RuntimePorts; changed: () => void; abort: (input: { id: string }) => void;
}) {
  const { store, now, newId } = ports;
  const save = ({ id, input }: { id?: string; input: ScheduleInput }) => {
    validate({ input });
    const previous = id === undefined ? undefined : requireSchedule({ store, id });
    const schedule = {
      ...input, id: id ?? newId(), nextRunAt: nextFor({ input, previous, now: now() }),
      lastRunAt: previous?.lastRunAt ?? null, lastStatus: previous?.lastStatus ?? null, lastSummary: previous?.lastSummary ?? null,
    };
    store.put({ schedule });
    changed();
    return schedule;
  };
  return {
    save, list: store.list, history: store.history,
    pause: ({ id, paused }: { id: string; paused: boolean }) => {
      const current = requireSchedule({ store, id });
      if (current.enabled === !paused) return current;
      return save({ id, input: { ...current, enabled: !paused } });
    },
    remove: ({ id }: { id: string }) => {
      store.remove({ id });
      abort({ id });
      changed();
    },
  };
}

function bindRuntime({ ports, active, changed, cutoff, canDispatch }: {
  ports: RuntimePorts; active: Map<string, Active>; changed: () => void; cutoff: () => number; canDispatch: () => boolean;
}) {
  const { store, now, reportError } = ports;
  return ({ schedule, manual }: { schedule: Schedule; manual: boolean }): Run | undefined => {
    const claim = admit({ ports, schedule, manual, resumedAt: cutoff() });
    if (!claim) return;
    const { run } = claim;
    if (run.status !== 'running') { changed(); return run; }
    const handler = claim.schedule.job.handler;
    ports.observeRun?.({ run, handler });
    const controller = new AbortController();
    const { work, outcome } = startExecution({ ports, run, controller, ...claim.schedule });
    const settled = outcome.then(({ status, summary, result }) => {
      let finished = { ...run, status, summary: summary.slice(0, 500), finishedAt: now() };
      try {
        store.atomic({ work: () => {
          result?.commit?.();
          store.finish({ run: finished });
          ports.settle?.({ run: finished, schedule: claim.schedule, result });
        } });
      } catch (error) {
        reportError({ error, runId: run.id });
        finished = { ...finished, status: 'failed', summary: 'Could not save the run result.' };
        store.finish({ run: finished });
      }
      ports.observeRun?.({ run: finished, handler });
      ports.changed();
    }).catch((error: unknown) => reportError({ error }));
    active.set(schedule.id, { controller, settled });
    void Promise.allSettled([work, settled]).then(() => {
      try { if (canDispatch()) admit({ ports, schedule, manual: false, overlap: true, resumedAt: cutoff() }); }
      catch (error) { reportError({ error }); }
      finally { active.delete(schedule.id); changed(); }
    });
    return run;
  };
}

function bindTimer({ after, reportError, canDispatch, tick }: Pick<RuntimePorts, 'after' | 'reportError'> & {
  canDispatch: () => boolean; tick: () => void;
}) {
  let cancelWake: (() => void) | undefined;
  const cancel = () => { cancelWake?.(); cancelWake = undefined; };
  function arm({ ms }: { ms: number }) {
    if (!canDispatch()) return;
    cancel();
    cancelWake = after({ ms, fire: () => {
      try { tick(); } catch (error) { reportError({ error }); }
      arm({ ms: 1000 });
    } });
  }
  return { arm, cancel };
}

function requireManualSlot(schedule: Schedule) {
  if (schedule.timing.kind !== 'once') return;
  if (schedule.job.handler !== 'run-prompt') throw new Error('One-time schedules run at their scheduled time.');
  if (schedule.nextRunAt === null || !schedule.enabled) throw new Error('This one-time schedule cannot run now.');
}

export function createScheduler({ ports }: { ports: RuntimePorts }) {
  const { store, now, after, reportError } = ports;
  let resumedAt = now();
  const active = new Map<string, Active>();
  let closed = false;
  let suspended = false;
  const canDispatch = () => !closed && !suspended;
  const { arm, cancel } = bindTimer({ after, reportError, canDispatch, tick });
  const changed = () => { ports.changed(); arm({ ms: 0 }); };
  const launch = bindRuntime({ ports, active, changed, cutoff: () => resumedAt, canDispatch });
  const records = bindRecords({ ports, changed, abort: ({ id }) => active.get(id)?.controller.abort(new Error('The schedule was deleted.')) });

  function tick() {
    if (!canDispatch()) return;
    for (const schedule of store.due({ now: now(), limit: 64, busy: [...active.keys()] })) {
      if (active.size >= concurrency) break;
      launch({ schedule, manual: false });
    }
  }
  function runNow({ id }: { id: string }) {
    const schedule = store.get({ id });
    if (closed || !schedule) throw new Error('This schedule is unavailable.');
    if (suspended) throw new Error('Schedules are paused while the device is asleep.');
    requireManualSlot(schedule);
    if (active.has(id)) throw new Error('This schedule is already running.');
    if (active.size >= concurrency) throw new Error('All schedule workers are busy. Try again when a run finishes.');
    return launch({ schedule, manual: true });
  }
  function suspend() {
    suspended = true;
    cancel();
  }
  function resume() {
    if (closed) return;
    resumedAt = now();
    suspended = false;
    arm({ ms: 0 });
  }
  async function close() {
    closed = true;
    cancel();
    for (const { controller } of active.values()) controller.abort(new Error('The app closed during this run.'));
    await Promise.allSettled([...active.values()].map(({ settled }) => settled));
  }
  store.recover({ now: resumedAt });
  arm({ ms: 0 });
  const waitForRun = async ({ id }: { id: string }) => { await active.get(id)?.settled; };
  return { ...records, runNow, waitForRun, suspend, resume, close };
}
