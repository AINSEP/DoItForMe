// Launch-only civil clock. Timers, performance.now() and the runner's elapsed deadlines stay real.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// This function is passed to Chromium verbatim, so it must be self-contained.
export function installCivilDate(base, readAdvance, target = globalThis) {
  const RealDate = target.Date;
  const { timeOrigin } = target.performance;
  const elapsed = target.performance.now.bind(target.performance);
  const now = () => Math.floor(timeOrigin + elapsed() + base + readAdvance());
  target.Date = new Proxy(RealDate, {
    get: (date, key, receiver) => key === 'now' ? now : Reflect.get(date, key, receiver),
    apply: () => new RealDate(now()).toString(),
    construct: (date, args, newTarget) => Reflect.construct(date, args.length ? args : [now()], newTarget),
  });
}

function rendererClock(initial) {
  // Playwright serializes the wrapper below along with installCivilDate, not runner closures.
  const advanceKey = 'difm-eval-clock-advance';
  globalThis.__advanceDemoClock = (advance) => sessionStorage.setItem(advanceKey, String(advance));
  return () => {
    try { return Number(sessionStorage.getItem(advanceKey) ?? initial); }
    catch (error) {
      // An opaque approval iframe does not have session storage.
      if (error?.name === 'SecurityError') return 0;
      throw error;
    }
  };
}

export function createDemoClock({ clock, dataDir }) {
  const base = Date.parse(clock.now) - (performance.timeOrigin + performance.now());
  const file = path.join(dataDir, 'eval-clock-offset');
  let offset = 0;
  const advances = [];
  writeFileSync(file, '0', { mode: 0o600, flag: 'wx' });
  const now = () => Math.floor(performance.timeOrigin + performance.now() + base + offset);
  const setOffset = (value) => {
    writeFileSync(file + '.next', String(value), { mode: 0o600, flag: 'wx' });
    renameSync(file + '.next', file);
    offset = value;
  };
  return {
    timeZone: clock.timeZone, now, toReal: (stamp) => stamp - base - offset,
    toCivil: (stamp) => stamp + base + (advances.findLast(({ at }) => at <= stamp)?.offset ?? 0),
    launch: { base, file, timeZone: clock.timeZone },
    get init() {
      return '(' + installCivilDate.toString() + ')(' + JSON.stringify(base) + ', (' + rendererClock.toString() + ')(' + JSON.stringify(offset) + '));';
    },
    reset() {
      advances.length = 0;
      setOffset(Date.parse(clock.now) - (performance.timeOrigin + performance.now()) - base);
      advances.push({ at: Date.now(), offset });
    },
    async advanceTo(page, stamp) {
      const delta = stamp - now();
      if (delta <= 0) throw new Error('The demo clock can only advance to a future time in an advanceable profile.');
      setOffset(offset + delta);
      advances.push({ at: Date.now(), offset });
      await page.evaluate((advance) => globalThis.__advanceDemoClock(advance), offset);
      return new Date(now()).toISOString();
    },
  };
}

export function installHostClock({ base, file, timeZone }, dataDir) {
  if (!Number.isFinite(base) || process.env.TZ !== timeZone ||
      (file !== undefined && file !== path.join(dataDir, 'eval-clock-offset'))) {
    throw new Error('Invalid demo clock launch configuration.');
  }
  installCivilDate(base, file ? () => Number(readFileSync(file, 'utf8')) : () => 0);
  const observed = { now: Date.now(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  writeFileSync(path.join(dataDir, 'eval-clock-start.json'), JSON.stringify(observed), { mode: 0o600 });
  console.info('[difm] Eval civil clock active');
}
