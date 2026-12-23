import { execFileSync } from 'node:child_process';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { openAinsep } from './ainsep.mjs';
import { startBrowserFixture } from './ainsep-sites/server.mjs';
import { createDemoClock } from './demo-clock.mjs';
import { openDisabledCalendar } from './demo/calendar-companion.mjs';
import { catalogFixtureRequirementFailure } from './failure.mjs';
import { fill } from './scenarios.mjs';
import { resolveChromiumExecutable } from './browser.mjs';
import { startHost, stopHost } from './server.mjs';
import { captureBaseline, resetSession } from './batches.mjs';
import { errorMessage } from './redact.mjs';

// The app resolves its data dir with realpath; the Codex session filter compares against it.
async function makeDataDir(dir) {
  await mkdir(dir, { recursive: true });
  return realpath(dir);
}

async function openBrowserFixture({ r, directory, prepareAinsep, headed, cloud, log }) {
  const build = await prepareAinsep().catch((error) => { throw catalogFixtureRequirementFailure('chrome', error); });
  const now = new Date();
  const site = await startBrowserFixture({ date: fill('{{date:+7}}', now), demo: r.c.suite === 'demo' });
  try {
    const companion = await openAinsep({ build, site, c: r.c, caseDir: directory, headed,
      captureDir: cloud ? path.join(directory, 'capture-ainsep') : undefined, log });
    // Keep setup navigation out of the scenario's request/submission log.
    site.records.length = 0;
    return { ...site, now, companion, mode: 'ainsep', facts: { ...site.facts, origin: site.origin, upload: companion.upload },
      audit: path.join(directory, 'ainsep-audit.jsonl'), close: async () => {
        try { await companion.close(); } finally { await site.close(); }
      } };
  } catch (error) {
    if (cloud && error instanceof Object) error.fixtureSite = site;
    else await site.close();
    throw error;
  }
}

function seedProfile(repo, dataDir) {
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/seed-demo.mjs', '--user-data', dataDir],
    { cwd: repo, timeout: 300_000, stdio: 'inherit' });
}

function cleanupWith(log) {
  const stops = [];
  let closing;
  return {
    defer: (stop) => stops.unshift(stop),
    close: () => closing ??= (async () => {
      const errors = [];
      for (const stop of stops) {
        try { await stop(); } catch (error) { log('  batch cleanup: ' + errorMessage(error)); errors.push(error); }
      }
      if (errors.length) throw new AggregateError(errors, 'Batch cleanup failed.');
    })(),
  };
}

async function openPrimary({ profile, repo, port, directory, dataDir, clock, openApp, executable, hostFixtures, cloud, batchReset, cleanup, log }) {
  const host = await startHost({ repo, port, dataDir, hostFixtures, clock: clock?.launch, chromiumPath: executable,
    trace: true, batchReset, logFile: path.join(directory, 'host.log'), log });
  cleanup.defer(() => stopHost({ host, port, log }));
  const app = await openApp({ engine: profile.engine, url: host.url, clock, reminder: Boolean(profile.reminder) || profile.reminderRetry,
    captureDir: cloud ? path.join(directory, 'capture-app') : undefined });
  cleanup.defer(app.close);
  const primary = { host, app, clock, dataDir, profile };
  if (batchReset) primary.plugins = await captureBaseline(primary);
  return primary;
}

async function prepareProfile({ r, profile, options, directory, cleanup }) {
  const { repo, prepareAinsep, headed, cloud, log } = options;
  const dataDir = await makeDataDir(path.join(directory, 'data'));
  if (profile.demoSeed) seedProfile(repo, dataDir);
  const clock = profile.clock && createDemoClock({ clock: profile.clock, dataDir });
  const browserFixture = profile.browser && await openBrowserFixture({ r, directory, prepareAinsep, headed, cloud, log });
  if (browserFixture) cleanup.defer(browserFixture.close);
  const ainsep = browserFixture ? { origin: browserFixture.origin, root: browserFixture.companion.root } : undefined;
  return { dataDir, clock, browserFixture, hostFixtures: { ...profile, ainsep } };
}

export async function openBatch({ r, profile, options, directory }) {
  const { repo, port, cloud, batchReset, openApp, log } = options;
  const cleanup = cleanupWith(log);
  try {
    const { dataDir, clock, browserFixture, hostFixtures } = await prepareProfile({ r, profile, options, directory, cleanup });
    const executable = options.executable ?? (clock ? resolveChromiumExecutable() : undefined);
    const primary = await openPrimary({
      profile, repo, port, directory, dataDir, clock, openApp, executable, cloud, batchReset, cleanup, log, hostFixtures,
    });
    const disabled = await openComparison({ profile, directory, repo, openApp, executable, batchReset, cloud, cleanup, log });
    return { ...primary, close: cleanup.close, directory, browserFixture, disabled };
  } catch (error) {
    await cleanup.close().catch((cleanupError) => log('  could not close failed batch: ' + errorMessage(cleanupError)));
    throw error;
  }
}

async function openComparison({ profile, directory, repo, openApp, executable, batchReset, cloud, cleanup, log }) {
  if (!profile.disabledCalendar) return;
  const disabled = await openDisabledCalendar({
    profileDir: directory + '-calendar-disabled', profile, repo, makeDataDir, openApp, executable, batchReset, captureDir: cloud ? path.join(directory, 'capture-calendar-disabled') : undefined, log,
  });
  cleanup.defer(disabled.close);
  disabled.profile = profile;
  if (batchReset) disabled.plugins = await captureBaseline(disabled);
  return disabled;
}

export async function prepareBatchCase({ session, r, cloud, publishFeed, createComputerState }) {
  const { dataDir, browserFixture, clock, disabled } = session;
  if (r.c.feedFixture) publishFeed(dataDir, r.c.feedFixture);
  if (r.c.computerFixture) createComputerState(dataDir);
  if (browserFixture) browserFixture.toReal = clock?.toReal;
  if (cloud) {
    const marker = JSON.stringify({ id: r.c.id, ainsepAudit: browserFixture?.audit });
    await writeFile(path.join(dataDir, 'eval-case.json'), marker, { mode: 0o600 });
    if (disabled) await writeFile(path.join(disabled.dataDir, 'eval-case.json'), marker, { mode: 0o600 });
  }
}

export async function verifyBatch(session, next) {
  const { host, app, browserFixture, disabled } = session;
  if (!host.alive() || !app.healthy()) return ['app host or page crashed'];
  const main = await resetSession({ ...session, browserFixture: browserFixture && {
    reset: () => browserFixture.companion.reset(next?.c.ainsepTabs),
  } });
  if (!disabled) return main;
  if (!disabled.host.alive() || !disabled.app.healthy()) return [...main, 'Calendar-disabled host or page crashed'];
  const comparison = await resetSession(disabled);
  return [...main, ...comparison.map((name) => 'Calendar-disabled: ' + name)];
}
