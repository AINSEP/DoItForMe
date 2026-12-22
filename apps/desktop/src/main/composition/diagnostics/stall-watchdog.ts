import { createStallWatchdog } from '@jini-ai/diagnostics';
import { catalogStallWriteFailure } from './catalog.ts';

type Stall = { operation: string; durationMs: number };
const threshold = 200;
const interval = 25;
let active: ReturnType<typeof createMainStallWatchdog> | undefined;

export function createMainStallWatchdog(report: (stall: Stall) => void, now = () => performance.now()) {
  return createStallWatchdog({ now, intervalMs: interval, thresholdMs: threshold,
    // Saved incident history names unattributed delay after the process it was measured in.
    report: ({ operation, durationMs }) => report({ operation: operation === 'event_loop' ? 'main.event_loop' : operation, durationMs }) });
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
