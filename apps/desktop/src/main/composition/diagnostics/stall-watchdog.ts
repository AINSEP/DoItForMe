import { catalogStallWriteFailure } from './catalog.ts';

type Stall = { operation: string; durationMs: number };
const threshold = 200;
const interval = 25;
let active: ReturnType<typeof createStallWatchdog> | undefined;

export function createStallWatchdog(report: (stall: Stall) => void, now = () => performance.now()) {
  let sampledAt = now();
  let attributedUntil = sampledAt;
  const record = (operation: string, durationMs: number) =>
    report({ operation, durationMs: Math.ceil(durationMs) });
  return {
    sample() {
      const time = now();
      const delay = time - Math.max(sampledAt, attributedUntil) - interval;
      sampledAt = time;
      if (delay > threshold) record('main.event_loop', delay);
    },
    measure<T>(operation: string, work: () => T): T {
      const start = now();
      try { return work(); }
      finally {
        const end = now();
        if (end - start > threshold && attributedUntil <= start) {
          attributedUntil = end;
          record(operation, end - start);
        }
      }
    },
  };
}

export function installMainStallWatchdog(report: (stall: Stall) => void) {
  const watchdog = createStallWatchdog((stall) => {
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
  return active ? active.measure(operation, work) : work();
}
