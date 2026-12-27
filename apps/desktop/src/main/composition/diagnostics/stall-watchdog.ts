import { createStallWatchdog } from '@jini-ai/observability/support-bundle';
import { catalogStallWriteFailure } from './catalog.ts';

type Stall = { operation: string; durationMs: number; tool?: string };
const threshold = 200;
const interval = 25;
let active: ReturnType<typeof createMainStallWatchdog> | undefined;

// A block after an await belongs to no measured span. The operations that were running since the last
// sample are the cheapest hint at its owner. Names only: command ids and IPC channels, never arguments.
const running: string[] = [];
let sinceSample: string | undefined;

export async function trackMainOperation<T>(operation: string, work: () => T | Promise<T>): Promise<T> {
  running.push(operation);
  sinceSample = operation;
  try { return await work(); }
  finally { running.splice(running.lastIndexOf(operation), 1); }
}

const ranDuring = () => sinceSample && /^[a-zA-Z][\w.:-]{0,127}$/u.test(sinceSample) ? { tool: sinceSample } : {};

export function createMainStallWatchdog(report: (stall: Stall) => void, now = () => performance.now()) {
  const watchdog = createStallWatchdog({ now, intervalMs: interval, thresholdMs: threshold,
    // Saved incident history names unattributed delay after the process it was measured in.
    report: ({ operation, durationMs }) => report(operation === 'event_loop'
      ? { operation: 'main.event_loop', durationMs, ...ranDuring() } : { operation, durationMs }) });
  return {
    measure: watchdog.measure,
    sample: () => {
      watchdog.sample();
      sinceSample = running.at(-1);
    },
  };
}

export function installMainStallWatchdog(report: (stall: Stall) => void) {
  const watchdog = createMainStallWatchdog((stall) => {
    try { report(stall); }
    catch (error) { console.warn(catalogStallWriteFailure(error)); }
  });
  active = watchdog;
  const timer = setInterval(watchdog.sample, interval).unref();
  return {
    close: () => {
      clearInterval(timer);
      if (active === watchdog) active = undefined;
    },
  };
}

export function measureMainWork<T>(operation: string, work: () => T): T {
  return active ? active.measure({ operation, work }) : work();
}
