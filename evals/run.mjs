#!/usr/bin/env node
/* Current browser cases require --suite ainsep [--ainsep-repo DIR], Claude or Codex, and a disposable
   AINSEP profile. The browser-case line in the usage note below describes the former DIFM companion. */
// DIFM AI evals: real prompts to the in-app assistant, graded on outcomes.
// Usage: pnpm run evals [--page todos] [--engine claude|codex|agy] [--quick | --stress | --holdout] [--repeat 3] [--case id,id]
//                         [--port 5231] [--data-root DIR] [--judge claude|codex] [--headed [--keep-open] [--new-window-per-case]] [--shared-data] [--list]
// --keep-open waits at each finished case for Enter or 60 seconds before continuing.
// Browser cases use only a disposable DIFM companion tab on the local fixture origin.
// Every case gets a fresh data dir and a fresh app host by default; --shared-data keeps one data dir
// for the whole run and resets it through the bridge between cases (faster, but leaks docs, Library
// files, action items and plugin states from case to case).
// Runs ONLY when the owner or the coordinator asks. Never in CI, in Codex Cloud, or automatically.

// Historical usage before the watch-window mode was added.

// DIFM AI evals: real prompts to the in-app assistant, graded on outcomes.
// Usage: pnpm run evals [--page todos] [--engine claude|codex|agy] [--quick | --stress | --holdout] [--repeat 3] [--case id,id]
//                         [--port 5231] [--data-root DIR] [--judge claude|codex] [--headed [--keep-open]] [--shared-data] [--list]
// --keep-open waits at each finished case for Enter or 60 seconds before closing its window.
// Browser cases use only a disposable DIFM companion tab on the local fixture origin.
// Every case gets a fresh data dir and a fresh app host by default; --shared-data keeps one data dir
// for the whole run and resets it through the bridge between cases (faster, but leaks docs, Library
// files, action items and plugin states from case to case).
// Runs ONLY when the owner or the coordinator asks. Never in CI, in Codex Cloud, or automatically.
import { captureChromeSite, captureManifest, captureSettings, cloudBanner, cloudLabel, finishCapture, initCloud, scriptedErrors, startCapture, unavailableChrome } from './lib/demo/cloud.mjs';
import { captureDocArtifacts, captureReminderControls, captureWorkbookControls } from './lib/demo/cloud-supplement.mjs';
import { createDemoClock } from './lib/demo-clock.mjs';
import { createDemoFixture } from './lib/demo-fixture.mjs';
import { runDisabledCalendar } from './lib/demo/calendar-companion.mjs';
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { bundledChromium, launchBrowser } from './lib/browser.mjs';
import { buildAinsep, openAinsep } from './lib/ainsep.mjs';
import { ainsepTurnControl } from './lib/ainsep-approval.mjs';
import { runChecks, secretCheck } from './lib/checks.mjs';
import { hasApprovalReceipt, hasSettledReply, officeDocumentReference, query, repliesSince } from './lib/db.mjs';
import { readLocalCalendar } from './lib/local-calendar.mjs';
import { bridge, goto, runTurns } from './lib/drive.mjs';
import { browserRecordSummaries, hasFailingOutcome, passRate, reportAttempt, writeReport } from './lib/report.mjs';
import { demoRoutes, fill, loadScenarios, SUITES, selectRuns } from './lib/scenarios.mjs';
import { dropFiles } from './lib/drop-files.mjs';
import { feedUrl, publishFeed } from './fixtures/fake-feed.mjs';
import { createComputerState, showComputerScreen } from './fixtures/fake-computer.mjs';
import { startBrowserFixture } from './lib/ainsep-sites/server.mjs';
import { buildApp, FORBIDDEN_PORTS, startHost, stopHost, stopTree } from './lib/server.mjs';
import { createWatchWindow, reuseWatchWindow } from './lib/watch-window.mjs';
import { writeTrace } from './lib/trace.mjs';
import { collectFailures } from './lib/tool-failures.mjs';
import { measureEfficiency } from './lib/efficiency.mjs';
import { DEMO_CASE_COUNT } from './lib/demo-metadata.mjs';
import { catalogCleanupFailure, catalogFixtureCheckpointFailure, catalogFixtureRequirementFailure } from './lib/failure.mjs';
import { measureInvokes, summaryLines } from './lib/invoke-metrics.mjs';
import { errorMessage, failureAttempt, FAIL, gradeChecks, harnessError, HARNESS_ERROR, mergeCaptureOutcome, PASS, preflightError, redactEvalText, safeDiagnostic, summaryLine } from './lib/outcome.mjs';
import { preflight, verifiedCalendarSeed } from './lib/preflight.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const runAsMain = import.meta.main ?? isDirectInvocation();

function isDirectInvocation() {
  if (!process.argv[1]) return false;
  try { return realpathSync(process.argv[1]) === import.meta.filename; }
  catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return false;
    throw error;
  }
}

const { values: opt } = parseArgs({
  args: runAsMain ? process.argv.slice(2) : [],
  options: {
    page: { type: 'string' }, engine: { type: 'string' }, quick: { type: 'boolean', default: false }, stress: { type: 'boolean', default: false },
    'shared-data': { type: 'boolean', default: false }, 'skip-build': { type: 'boolean', default: false },
    repeat: { type: 'string', default: '1' }, case: { type: 'string' }, port: { type: 'string' },
    'data-root': { type: 'string' }, judge: { type: 'string', default: 'claude' }, headed: { type: 'boolean', default: false },
    'new-window-per-case': { type: 'boolean', default: false },
    'keep-open': { type: 'boolean', default: false }, 'real-chrome': { type: 'boolean', default: false },
    suite: { type: 'string' }, summary: { type: 'boolean', default: false }, 'ainsep-repo': { type: 'string' },
    'cloud-fixture': { type: 'boolean', default: false }, list: { type: 'boolean', default: false }, coverage: { type: 'boolean', default: false }, holdout: { type: 'boolean', default: false },
  },
});

const log = (...args) => console.log(...args.map((value) => typeof value === 'string' ? redactEvalText(value) : value));
const home = (p) => p.replace(os.homedir(), '~');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The old collector documented its reuse and grading policy in these two notes.

/*
 * One listener per page, shared by every case that reuses it, so page crashes stay visible.
 * The log is never cleared: each case grades only the entries after its own start index.
 */

/*
 * A reused page keeps earlier cases' errors; only this case's own may turn a timeout into a fail.
 */

// Reuse the listener and replace its buffer when a case starts.
const pageErrorLogs = new WeakMap();
const PAGE_ERROR_LIMIT = 20;
const PAGE_ERROR_LENGTH = 240;

export function beginPageErrors(page) {
  if (!pageErrorLogs.has(page)) {
    page.on('pageerror', (error) => recordPageError(pageErrorLogs.get(page), error));
  }
  const buffer = { messages: [], overflow: 0 };
  pageErrorLogs.set(page, buffer);
  return buffer;
}

function recordPageError(buffer, error) {
  if (buffer.messages.length >= PAGE_ERROR_LIMIT) {
    buffer.overflow++;
    return;
  }
  buffer.messages.push(safeDiagnostic(errorMessage(error).split('\n', 1)[0], PAGE_ERROR_LENGTH));
}

const cloud = opt['cloud-fixture'];
const fixturesDir = path.join(repo, 'evals', 'fixtures');
let demoSuite, port, tier, seeds, runs, startedAt, runDir, shotsDir;
if (runAsMain) {
if (cloud && (opt.suite !== 'demo' || !opt['skip-build'] || opt.list || opt.headed || opt['shared-data'] || opt.engine || opt.repeat !== '1')) {
  throw new Error('--cloud-fixture requires --suite demo --skip-build and isolated headless cases; no engine override.');
}
if (!cloud && !opt.list && !opt.coverage && (process.env.CI || process.env.CODEX_CI || process.env.CODEX_SANDBOX)) {
  console.error('The AI evals never run in CI or Codex Cloud. Run them locally when the owner or coordinator asks.');
  process.exit(2);
}
if (opt['keep-open'] && !opt.headed) throw new Error('--keep-open requires --headed.');
demoSuite = opt.suite === 'demo';
port = Number(opt.port ?? (demoSuite ? 5233 : 5231));
if (FORBIDDEN_PORTS.has(port)) { console.error(`Port ${port} is the owner's. Use another port.`); process.exit(2); }
if (opt.engine && !['claude', 'codex', 'agy'].includes(opt.engine)) { console.error('--engine must be claude, codex or agy.'); process.exit(2); }
if (opt['real-chrome']) throw new Error('--real-chrome is no longer supported. Evals may use only the disposable browser fixture.');
if (opt.suite !== undefined && !SUITES.includes(opt.suite)) throw new Error(`Choose --suite ${SUITES.join(', ')}.`);
if (demoSuite && (opt['shared-data'] || opt.quick || opt.stress || opt.holdout || opt.coverage)) throw new Error(`The demo suite uses all ${DEMO_CASE_COUNT} cases by default and a fresh profile per case.`);
if (demoSuite && (opt['data-root'] || process.env.DIFM_EVALS_DATA)) throw new Error('The demo suite uses a throwaway system temp root. Unset DIFM_EVALS_DATA and omit --data-root.');
if (demoSuite) opt.engine ??= 'codex';
if (cloud) opt.judge = undefined;
if (['ainsep', 'demo'].includes(opt.suite) && opt.engine === 'agy') throw new Error('The AINSEP suite requires Claude Code or Codex. Gemini cannot enforce per-run browser isolation.');
if (opt['ainsep-repo'] && !['ainsep', 'demo'].includes(opt.suite)) throw new Error('--ainsep-repo requires --suite ainsep or --suite demo.');
if ([opt.quick, opt.stress, opt.holdout].filter(Boolean).length > 1) { console.error('Choose one of --quick, --stress or --holdout.'); process.exit(2); }
// --case runs are spot checks: tier "case", so they never become the baseline for a quick, stress or core diff.
tier = opt.case ? 'case' : opt.holdout ? 'holdout' : opt.stress ? 'stress' : opt.quick ? 'quick' : 'core';
seeds = JSON.parse(await readFile(path.join(fixturesDir, 'seeds.json'), 'utf8'));

const cases = await loadScenarios({ dir: path.join(repo, 'evals', 'scenarios') });
if (demoSuite && cases.filter((c) => c.suite === 'demo').length !== DEMO_CASE_COUNT) throw new Error(`The demo suite must contain exactly ${DEMO_CASE_COUNT} cases.`);
if (opt.coverage) {
  const { writeCoverage } = await import('./lib/coverage.mjs');
  process.exit(await writeCoverage({ repo, cases }) ? 0 : 1);
}
const allTiers = opt.list && !opt.quick && !opt.stress && !opt.holdout;
const wanted = opt.case?.split(',');
if (wanted?.some((item) => cases.some((c) => c.id === item.split(':')[0] && c.suite !== opt.suite))) {
  throw new Error('A requested case belongs to a different suite. Select the matching --suite.');
}
const selectedRuns = selectRuns({ cases, suite: opt.suite, allTiers, holdout: opt.holdout, page: opt.page, engine: opt.engine, quick: opt.quick, stress: opt.stress, only: wanted, repeat: Math.max(1, Number(opt.repeat) || 1) });
runs = cloud ? selectedRuns.map((run) => ({ ...run, engine: 'claude' })) : selectedRuns;
if (opt.list || !runs.length) {
  for (const r of runs) log(`${r.c.id.padEnd(34)} ${r.engine.padEnd(7)} ${r.c.tier.padEnd(7)} ${r.c.page.padEnd(14)} ${r.c.skip ? `SKIP: ${r.c.skip}` : r.c.holdout ? 'HOLDOUT' : ''}`);
  log(`${cases.length} cases in total; ${runs.length} runs selected.`);
  process.exit(runs.length ? 0 : 1);
}

if (opt['shared-data'] && runs.some(({ c }) => !c.skip && (c.demo || c.browserFixture ||
  c.computerFixture || c.feedFixture || c.transcriptionFixture || c.reminderRetry || c.calendarWrites ||
  c.fixture?.some(({ calendarLocal }) => calendarLocal) || c.turns.some(({ calendarLocal }) => calendarLocal)))) {
  throw new Error('Demo, Calendar write and host-fixture cases require per-case data directories.');
}

startedAt = new Date().toISOString();
const stamp = startedAt.replace(/[:.]/g, '-').slice(0, 19);
const dataRoot = opt['data-root'] ?? process.env.DIFM_EVALS_DATA ?? path.join(os.tmpdir(), 'difm-evals');
await mkdir(dataRoot, { recursive: true });
runDir = await mkdtemp(path.join(dataRoot, `run-${stamp}-`));
shotsDir = path.join(runDir, 'shots');
await mkdir(shotsDir, { recursive: true });
if (cloud) await initCloud({ runDir, repo });
log(`${runs.length} runs (${tier} tier, ${opt['shared-data'] ? 'one shared data dir' : 'fresh data dir per case'}). Artifacts in ${runDir}`);

}

// The app resolves its data dir with realpath; the Codex session filter compares against it.
async function makeDataDir(dir) { await mkdir(dir, { recursive: true }); return realpathSync(dir); }

let host, companionHost;
let chromium, activeCompanion, activeSite;
let watchWindow;
const attempts = [];
const stop = async () => {
  await stopHost({ host, port, log });
  if (companionHost) await stopHost({ ...companionHost, log });
  await activeCompanion?.close().catch((error) => log(catalogCleanupFailure('close the AINSEP companion', error)));
  await activeSite?.close().catch((error) => log(catalogCleanupFailure('close the AINSEP fixture server', error)));
  await chromium?.browser.close().catch(() => {});
  await chromium?.server.close().catch(() => {});
  await stopTree({ pid: chromium?.pid, log });
};
if (runAsMain) process.once('SIGINT', () => { void stop().then(() => process.exit(130)); });
if (runAsMain) process.once('SIGTERM', () => { void stop().then(() => process.exit(143)); });

async function showCaseBanner(page, key, phase, done = false) {
  if (!opt.headed || !page || page.isClosed()) return;
  await page.evaluate(({ key, phase, done }) => {
    const id = 'difm-eval-watch-banner';
    let banner = document.getElementById(id);
    if (!banner) {
      banner = document.createElement('div');
      banner.id = id;
      banner.setAttribute('role', 'status');
      Object.assign(banner.style, {
        position: 'fixed', top: '6px', left: '50%', transform: 'translateX(-50%)', zIndex: '2147483647',
        maxWidth: '90vw', padding: '5px 12px', color: '#fff', background: '#17325f',
        borderRadius: '8px', font: '600 13px/1.35 system-ui', pointerEvents: 'none',
      });
      document.body.append(banner);
    }
    const lastTurn = banner.dataset.lastTurn;
    if (phase.startsWith('Turn ')) banner.dataset.lastTurn = phase;
    else if (!done) delete banner.dataset.lastTurn;
    banner.textContent = [key, done && lastTurn, phase].filter(Boolean).join(' · ');
  }, { key, phase, done }).catch(() => {});
}

async function keepCaseOpen(page, r, outcome) {
  if (!opt['keep-open'] || !page || page.isClosed()) return;
  await page.bringToFront().catch(() => {});
  await showCaseBanner(page, `${r.c.id} · ${r.engine}`, `${outcome?.status ?? 'error'} — press Enter to continue`, true);
  log('  Press Enter to continue (60 second timeout).');
  await new Promise((resolve) => {
    const reader = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
    let timer;
    const done = () => {
      clearTimeout(timer);
      reader.close();
      page.off('close', done);
      resolve();
    };
    reader.once('line', done);
    page.once('close', done);
    timer = setTimeout(done, 60_000);
  });
}

async function settle({ page }) {
  await page.keyboard.press('Escape').catch(() => {});
  // A fresh data dir starts on the workspace setup screen; skip it the way a user would.
  for (const name of [/^Skip( for now| setup)?$/i, /^(Get started|Start|Done|Finish)$/i]) {
    const b = page.getByRole('button', { name }).first();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(800); }
  }
}

// Before watch-window reuse, every case opened a context. Reuse clears browser storage instead.
/* Opens the app in a new browser context (fresh localStorage) and skips first-run screens. */
/** Opens the app in a clean browsing session and skips first-run screens. */
async function openApp({ url, clock, reminder, captureDir, reuse = false, state = {} }) {
  const viewport = { width: 1440, height: 900 };
  let context, page;
  const close = async () => {
    if (captureDir && page) await finishCapture({ context, page, dir: captureDir });
    else if (reuse) await watchWindow?.park();
    else await context?.close();
  };
  try {
    if (reuse) {
      watchWindow ??= await createWatchWindow({ browser: chromium.browser, viewport });
      ({ context, page } = watchWindow);
      state.pageErrors = beginPageErrors(page);
      await watchWindow.prepare(url, clock);
    } else {
      context = await createCaseContext({ viewport, captureDir, clock, url });
      page = await context.newPage();
      state.pageErrors = beginPageErrors(page);
    }
    if (reminder) await context.grantPermissions(['notifications'], { origin: new URL(url).origin });
    await loadCasePage({ page, captureDir, url, reuse });
    return { page, close };
  } catch (error) {
    await close().catch((cleanupError) => log(catalogCleanupFailure('close the case window after setup failed', cleanupError)));
    throw error;
  }
}

async function createCaseContext({ viewport, captureDir, clock, url }) {
  const context = await chromium.browser.newContext({ viewport,
    ...(captureDir ? captureSettings(captureDir) : {}), ...(clock ? { timezoneId: clock.timeZone, locale: 'en-US' } : {}) });
  try {
    if (captureDir) await startCapture(context);
    if (clock) await context.addInitScript(clock.init);
    const host = new URL(url);
    const localOrigins = new Set([host.origin, `http://127.0.0.1:${host.port}`]);
    await context.route(/^https?:/iu, (route) => localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    return context;
  } catch (error) {
    await context.close().catch((cleanupError) => log(catalogCleanupFailure('close the case context after setup failed', cleanupError)));
    throw error;
  }
}

async function loadCasePage({ page, captureDir, url, reuse }) {
  if (captureDir) await cloudBanner(page, process.env.DIFM_CLOUD_DEMO_CASE);
  // The first load of a fresh host compiles the renderer through Vite; under load that can take minutes.
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  if (reuse) await page.bringToFront();
  await page.waitForFunction(() => Boolean(window.difm), null, { timeout: 180_000 });
  await page.waitForTimeout(1500);
  await settle({ page });
}

// Exercise MediaRecorder with a synthetic input and keep the real microphone out of the eval.
async function installMicrophoneFixture(page) {
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async (constraints) => {
      if (!constraints.audio || constraints.video) throw new Error('The recording fixture accepts an audio-only request.');
      const context = new AudioContext();
      const source = context.createOscillator();
      const output = context.createMediaStreamDestination();
      source.connect(output);
      source.start();
      const track = output.stream.getAudioTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => { stop(); source.stop(); void context.close(); };
      await context.resume();
      return output.stream;
    } });
  });
}

/**
 * Best-effort clean slate between cases without restarting the server (--shared-data only): removes to-dos and other
 * tasks, schedules and memories, and restores English, light theme and the dock button. Trash, docs,
 * sheets, decks and Library files stay (emptying Trash needs a confirm), so those checks only count
 * items touched during the case (`fresh`).
 */
async function resetState({ page }) {
  const problems = [];
  const step = async (name, fn) => { try { await fn(); } catch (e) { problems.push(`${name}: ${errorMessage(e)}`); } };
  const call = (c, input) => bridge({ page, call: c, input });
  await step('display', () => call('appData.saveDisplay', { locale: 'en', theme: 'light', hideAssistantButton: false }));
  await step('tasks', async () => { for (const t of await call('tasks.list', {})) await call('tasks.remove', { id: t.id }); });
  await step('schedules', async () => {
    const r = await call('schedules.request', { action: 'list' });
    for (const s of Array.isArray(r) ? r : (r?.schedules ?? [])) await call('schedules.request', { action: 'delete', id: s.id });
  });
  await step('memory', async () => {
    for (const state of ['accepted', 'candidate']) {
      for (let i = 0; i < 20; i++) {
        const p = await call('memory.list', { state, query: '', offset: 0 });
        if (!p.entries.length) break;
        for (const m of p.entries) await call('memory.mutate', { action: 'delete', id: m.id });
      }
    }
  });
  if (problems.length) log(`  reset: ${problems.join(' | ')}`);
}

async function confirmBrowserIsolation({ page, browserFixture, computerFixture }) {
  const call = (call, input) => bridge({ page, call, input, confirmDialogs: false });
  const [modes, ainsep, computer, plugins, servers] = await Promise.all([
    call('actionModes.request', { action: 'state' }),
    call('commands.invoke', { id: 'browser.ainsep_status', input: {} }),
    call('computerUse.request', { type: 'state' }),
    call('plugins.list'), call('mcp.list'),
  ]);
  const active = browserFixture?.companion;
  const browsers = active?.isConnected() ? [active.browser] : [];
  const ainsepOK = active ? ainsep?.installed === true && ainsep?.compatible === true && ainsep?.enabled === true &&
    JSON.stringify(ainsep.browsers) === JSON.stringify(browsers) : ainsep?.enabled === false && ainsep?.browsers === null;
  if (!ainsepOK || plugins?.find((plugin) => plugin.id === 'ainsep')?.enabled !== Boolean(active) ||
    plugins?.find((plugin) => plugin.id === 'browser-tab')?.enabled !== false ||
    !Array.isArray(servers) || servers.some((server) => !server.pluginManaged && server.status !== 'disabled') ||
    modes?.chromeIntegration?.claude !== false || modes?.enabled?.['browser-tab'] !== false ||
    modes?.permissions?.['browser-tab']?.length !== 0 || modes?.active?.['browser-tab'] !== undefined ||
    (computerFixture ? computer?.provider !== 'eval-computer' : computer?.native !== false)) {
    throw new Error('Could not confirm browser isolation for this eval case.');
  }
  await active?.assertIsolated();
}

async function seedLocalCalendar({ page, dataDir, seed }) {
  // Seeds the bundled local Calendar through its own bridge, the same path as the Calendar page.
  const { existingTitle, ...input } = seed;
  let saved;
  if (!existingTitle) saved = await bridge({ page, call: 'calendar.request', input: { action: 'create', input } });
  else {
    const matches = readLocalCalendar(dataDir).filter(({ title }) => title === existingTitle);
    if (matches.length !== 1) throw harnessError('Expected exactly one local Calendar event named ' + existingTitle);
    const { id: eventId, updated } = matches[0];
    saved = await bridge({ page, call: 'calendar.request', input: {
      action: 'update', input: { ...input, eventId, etag: String(updated) },
    } });
  }
  // Verify the live table right after the write: a bridge success alone would let later checks
  // grade the app against a fixture it never actually had.
  return verifiedCalendarSeed(saved, readLocalCalendar(dataDir));
}

// Expected fixture identities are re-checked by the preflight before the first model turn.
function rememberLibrary(state, item) {
  if (!item?.id || state.fixtureExpected.library.some(({ id }) => id === item.id)) return;
  state.fixtureExpected.library.push({ id: item.id, name: item.name });
}

function rememberCalendar(state, row, replace = false) {
  const list = state.fixtureExpected.calendar;
  // Only an edit replaces its target. Two creates that return one ID must stay two expectations.
  const index = replace ? list.findIndex(({ id }) => id === row.id) : -1;
  const entry = { id: row.id, title: row.title, start: row.start, end: row.end };
  if (index < 0) list.push(entry); else list[index] = entry;
  return row;
}

async function casePreflight({ page, serverUrl, dataDir, expected }) {
  const reason = await rendererHostProblem(serverUrl);
  if (reason) return { ok: false, problems: [reason], reason };
  const pageAttached = Boolean(page && !page.isClosed());
  const library = expected.library.length ? query({ dataDir, sql: 'SELECT id, name FROM library_items' }) : [];
  const calendar = expected.calendar.length ? readLocalCalendar(dataDir) : [];
  return preflight({
    serverAnswered: true, pageAttached,
    library: { expected: expected.library, actual: library },
    calendar: { expected: expected.calendar, actual: calendar },
  });
}

function rendererOrigin(url) {
  if (!URL.canParse(url)) return undefined;
  const origin = new URL(url);
  if (origin.protocol === 'http:' && origin.hostname === 'localhost' && !origin.username && !origin.password) return origin;
}

async function rendererHostProblem(serverUrl) {
  // The host serves the renderer document at / on the exact origin the runner started. A direct
  // GET must succeed without a redirect: only this localhost origin is contacted, never another
  // host, and localhost keeps its port instead of being rewritten to 127.0.0.1.
  const origin = rendererOrigin(serverUrl);
  if (!origin) return 'The app server URL is missing or is not a local http://localhost origin.';
  const host = origin.host.slice(0, 100);
  let reason;
  try {
    const response = await fetch(new URL('/', origin), { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) reason = `The app server at ${host} answered HTTP ${response.status} for its renderer document.`;
    if (response.body) await response.body.cancel().catch((error) => log(catalogCleanupFailure('cancel the renderer document response', error)));
  } catch (error) {
    reason = error?.name === 'TimeoutError'
      ? `The app server at ${host} did not answer within 5s with its renderer document.`
      : `The app server at ${host} is not answering with its renderer document.`;
  }
  return reason;
}

async function runOne(options) {
  const { c, engine, attempt, state = {} } = options;
  const key = `${c.id}-${engine}-${attempt}`;
  const base = { id: c.id, page: c.page, engine, attempt, command: c.command };
  if (c.skip) return { ...base, status: 'skipped', skip: c.skip, reason: c.skip, checks: [], seconds: 0 };
  return runCaseStages(state, {
    setup: () => setupCase({ ...options, state, key, base }),
    turn: driveCase,
    check: checkCase,
    capture: captureCase,
  });
}

export async function runCaseStages(state, { setup, turn, check, capture }) {
  state.phase = 'setup';
  const context = await setup();
  state.phase = 'turn';
  const driven = await turn(context);
  // The case ran; a later trace or capture error must not overwrite what it proved.
  state.phase = 'capture';
  const outcome = await check(context, driven);
  try {
    const evidence = await capture(context, driven, outcome);
    return { ...outcome, ...evidence };
  } catch (error) {
    log(catalogCleanupFailure('capture the graded case', error));
    const gaps = [{ code: 'f', category: 'Engine or harness problem', evidence: 'Trace unavailable after harness error.', fix: 'Check the host and trace setup logs.' }];
    return mergeCaptureOutcome({ ...outcome, gaps }, 'Trace could not be written after the case ran.');
  }
}

function filledCase({ c, clock, browserFixture }) {
  const seed = c.seed ? seeds[c.seed] : [];
  if (!seed) throw harnessError(`Unknown seed "${c.seed}" (see evals/fixtures/seeds.json).`);
  const fixtureNow = clock ? new Date(c.clock.now) : browserFixture?.now;
  return fill({ ...c, fixture: [...seed, ...(c.fixture ?? [])] }, fixtureNow, browserFixture?.facts);
}

function beginCase({ c, engine, state, clock, browserFixture, key }) {
  if (clock) process.env.TZ = c.clock.timeZone;
  const civilNow = clock?.now ?? Date.now;
  const nowElapsed = clock ? () => performance.now() : Date.now;
  const cc = filledCase({ c, clock, browserFixture });
  const budget = cc.budget[cloud ? 'codex' : engine];
  initCaseState(state, { nowElapsed, toCivil: clock?.toCivil });
  log(`\n[${key}] ${cc.title ?? ''}`);
  return { cc, budget, civilNow, nowElapsed };
}

function initCaseState(state, { nowElapsed, toCivil }) {
  // Setup errors before the first prompt are the harness's; later phases can prove app behavior.
  state.fixtureExpected = { library: [], calendar: [] };
  state.startedAt = nowElapsed();
  state.nowElapsed = nowElapsed;
  state.toCivil = toCivil;
}

async function setupCase(options) {
  const { page, dataDir, engine, state, browserFixture, disabledCompanion, clock } = options;
  const timing = beginCase(options);
  const { cc, civilNow } = timing;
  await settle({ page });
  await confirmGeminiTools(page, engine);
  await confirmBrowserIsolation({ page, browserFixture, computerFixture: cc.computerFixture });
  if (opt['shared-data'] && cc.reset !== false) await resetState({ page });
  const { vars, route, resolve } = await openFixtureRoute({ page, dataDir, cc });
  await configureFixturePlugins(page, cc);
  const fixture = await seedCase({ page, dataDir, cc, clock, vars, browserFixture, state, engine, disabledCompanion, resolve, route });
  const checks = await admitCase({ ...options, cc, civilNow, ...fixture });
  return { ...options, ...timing, ...fixture, ...checks, vars };
}

async function confirmGeminiTools(page, engine) {
  if (engine !== 'agy') return;
  const { geminiToolsEvalSetupHint } = await import('../apps/desktop/src/contracts/gemini-tools.ts');
  const status = await bridge({ page, call: 'commands.invoke', input: { id: 'agent.geminiToolsStatus', input: {} }, confirmDialogs: false });
  if (status?.state !== 'ready') throw new Error(status?.state === 'setup-required'
    ? geminiToolsEvalSetupHint : 'Gemini tools are unavailable. Check the bridge status in Do It For Me Settings → AI agent before running agy evals.');
}

async function openFixtureRoute({ page, dataDir, cc }) {
  const vars = {};
  if (cc.demo) vars.demo = JSON.parse(await readFile(path.join(dataDir, 'lantern-kelp-demo.json'), 'utf8'));
  let route = cc.route ?? 'chat';
  if (cc.openDemo) {
    const { type, name } = cc.openDemo;
    vars.demoItem = vars.demo[type]?.[name];
    if (!vars.demoItem) throw new Error(`Demo ${type} item not found: ${name}`);
    if (cc.surface === 'dock') route = demoRoutes[type](vars.demoItem);
  }
  await goto({ page, route: fixtureMountRoute(route, cc) });
  // Fixture steps call the app bridge; `as` names a result so later inputs can say "$name.id".
  const resolve = (v) => typeof v === 'string' && v.startsWith('$') ? v.slice(1).split('.').reduce((o, k) => o?.[k], vars)
    : Array.isArray(v) ? v.map(resolve) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)])) : v;
  return { vars, route, resolve };
}

function fixtureMountRoute(route, cc) {
  // Direct DB fixtures need a first mount after seeding, not a second write of the same hash.
  const seedBeforeMount = cloud && ['docs-pending', 'sheets', 'slides', 'files', 'today'].includes(cc.fixtureRequirements);
  if (route.includes('{{fixture.')) return 'dashboard';
  if (seedBeforeMount) return route === 'dashboard' ? 'tasks' : 'dashboard';
  return route;
}

async function configureFixturePlugins(page, cc) {
  if (cc.calendarWrites && !cc.keepJobApplications) {
    // Keep the Calendar fixture's plugin set stable. The original reason below was specific to external writes.
    /* The job-application task type intentionally makes external tools read-only.
     * Turn it off in Calendar write scenarios against the isolated fake provider. */
    await bridge({ page, call: 'plugins.toggle', input: { id: 'apply-to-jobs', enabled: false } });
  }
  if (cc.computerFixture) {
    await bridge({ page, call: 'actionModes.request', input: { action: 'toggle', mode: 'computer', enabled: true } });
    const apps = await bridge({ page, call: 'computerUse.request', input: { type: 'apps' }, confirmDialogs: false });
    if (apps.length !== 1 || apps[0]?.id !== 'eval-desk') throw new Error('Refusing a non-fixture computer app.');
    const session = await bridge({ page, call: 'computerUse.request', input: { type: 'start', apps: ['eval-desk'] }, confirmDialogs: false });
    if (!session.active || session.provider !== 'eval-computer') throw new Error('Fake computer grant did not start.');
  }
}

async function seedCase({ page, dataDir, cc, clock, vars, browserFixture, state, engine, disabledCompanion, resolve, route }) {
  const demo = clock && createDemoFixture({ c: cc, page, dataDir, clock, vars, browserFixture, state, engine, disabledCompanion, cloud });
  await demo?.seed();
  for (const f of cc.fixture) {
    const input = resolve(f.input);
    const result = await seedCaseFixture({ page, dataDir, state, cc, f, input });
    if (f.as) vars[f.as] = result;
  }
  await shareSigningFixture({ page, cc, vars });
  vars.feed = { url: feedUrl };
  const interpolate = (value) => typeof value === 'string'
    ? value.replace(/\{\{fixture\.([^}]+)\}\}/g, (_, field) => {
      const result = resolve('$' + field);
      if (result === undefined) throw new Error(`Unknown fixture field ${field}.`);
      return String(result);
    })
    : Array.isArray(value) ? value.map(interpolate)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v)])) : value;
  if (cc.fixture.length || demo) await goto({ page, route: interpolate(route) });
  await demo?.require();
  return { demo, interpolate };
}

async function shareSigningFixture({ page, cc, vars }) {
  if (['demo-script-signing-main', 'demo-script-signing-dock'].includes(cc.id) ||
    (cloud && cc.fixtureRequirements === 'signing' && cc.surface === 'main')) {
    await bridge({ page, call: 'library.request', input: { type: 'share', id: vars.sampleLease.id, shared: true } });
  }
}

async function seedCaseFixture({ page, dataDir, state, cc, f, input }) {
  if (f.calendarLocal) {
    return rememberCalendar(state, await seedLocalCalendar({ page, dataDir, seed: f.calendarLocal }), Boolean(f.calendarLocal.existingTitle));
  }
  if (f.drop) return dropFiles({ page, step: f, fixturesDir, cloud, materializeDocs: cc.fixtureRequirements === 'docs-new',
    onSeeded: (item) => rememberLibrary(state, item) });
  return bridge({ page, call: f.call, input });
}

async function admitCase({ page, dataDir, cc, state, engine, browserFixture, serverUrl, civilNow, demo, interpolate }) {
  const turns = interpolate(cc.turns);
  if (cc.microphoneFixture) await installMicrophoneFixture(page);
  const since = civilNow();
  state.since = since;
  const realSince = state.realSince = Date.now();
  const snapshots = new Map();
  const checkWith = (checks, extra) => runChecks({ c: { checks, turns }, page, dataDir, browserFixture,
    since, startingEngine: engine, snapshots, judgeEngine: opt.judge, log, ...extra });
  const baseline = await checkWith(interpolate(cc.baseline ?? []), {});
  if (demo) state.fixtureEvidence.push({ id: 'baseline', status: baseline.every(({ pass }) => pass) ? 'verified' : 'failed', detail: baseline });
  if (baseline.some(({ pass }) => !pass)) throw harnessError(`Invalid fixture baseline: ${baseline.filter(({ pass }) => !pass).map(({ name, detail }) => name + ' ' + detail).join('; ')}`);
  // Before the first model turn: the case may start only when the server answers, the page is
  // attached and every seeded fixture still verifies in the live data.
  const ready = await casePreflight({ page, serverUrl, dataDir, expected: state.fixtureExpected });
  if (!ready.ok) throw preflightError(ready.reason);
  await waitForStartingEngine(page, engine);
  return { turns, since, realSince, checkWith };
}

async function waitForStartingEngine(page, engine) {
  const startingEngines = new Map([['codex', 'codex'], ['claude', 'claude'], ['agy', 'antigravity']]);
  const startingEngine = startingEngines.get(engine);
  if (!startingEngine) throw harnessError(`Unknown starting engine "${engine}".`);
  // A fresh data dir scans the installed engines on start; wait until Claude Code or Codex is listed.
  try {
    // Each case waits for its own starting engine, which may also be Gemini (Antigravity).
    await page.waitForFunction(async (id) => {
      try {
        return (await window.difm.chat.listAgents()).some((agent) => agent.id === id && agent.available === true);
      } catch (error) {
        // The bridge can reject while the app is still starting; keep polling until the deadline.
        if (error instanceof Error) return false;
        throw error;
      }
    }, startingEngine, { timeout: 90_000, polling: 1000 });
  } catch (error) {
    throw harnessError(`The starting engine ${startingEngine} is not available.`, error);
  }
}

function caseReferences({ page, dataDir, since }) {
  const references = {};
  references.select = async (file) => {
    const [chat] = query({ dataDir, db: 'chats', sql: "SELECT conversation_id FROM ai_chat_messages WHERE role='user' AND created_at>=? ORDER BY created_at DESC LIMIT 1", params: [since] });
    if (!file || !chat) throw new Error('Seeded Library references require an existing conversation in this case.');
    references.selected = 'LIB:' + file.id;
    const input = { conversationId: chat.conversation_id };
    const refs = await bridge({ page, call: 'chat.files.references', input });
    await bridge({ page, call: 'chat.files.saveReferences', input: { ...input, references: [...new Set([...refs.map(({ reference }) => reference), references.selected])] } });
  };
  return references;
}

async function driveCase(context) {
  const { page, dataDir, cc, engine, key, budget, state, demo, since, civilNow, nowElapsed, browserFixture, turns, checkWith } = context;
  const references = caseReferences(context);
  const t0 = nowElapsed();
  const hardDeadline = t0 + Math.max(budget * 2, 180) * 1000;
  const drive = await runTurns({ page, c: { ...cc, turns }, engine, shotsDir, key, hardDeadline, log, progress: state,
    civilNow, nowElapsed, ownerCheckpoint: demo?.owner,
    afterTurn: demo && ((context) => demo.afterTurn({ ...context, since })),
    beforeApprovalCheckpoint: demo?.beforeApproval, onSurface: demo?.onSurface,
    turnControl: browserFixture && ((options) => ainsepTurnControl({ ...options, browserFixture, log })),
    onTurn: (n) => showCaseBanner(page, key, `Turn ${n}`),
    readReply: (start) => repliesSince({ dataDir, since: start }).at(-1)?.content,
    hasReply: (start) => hasSettledReply({ dataDir, since: start }),
    isBusy: (start) => query({ dataDir, db: 'chats',
      sql: "SELECT 1 FROM ai_chat_messages WHERE role='assistant' AND created_at >= ? AND run_status IN ('queued','running') LIMIT 1",
      params: [start] }).length > 0,
    checkpoint: (checks, routes, approvals, turnSince, shots, choiceShown) => checkWith(checks, {
      url: page.url(), routes, approvals, turnSince, shots, choiceShown, replies: repliesSince({ dataDir, since: turnSince }).map(({ content }) => content),
    }),
    selectedReference: ({ referenceDocument }) => referenceDocument
      ? officeDocumentReference({ dataDir, title: referenceDocument }) : references.selected,
    beforePrompt: () => confirmBrowserIsolation({ page, browserFixture, computerFixture: cc.computerFixture }),
    beforeTurn: (step, index) => prepareCaseTurn(context, step, index, seedLocalCalendar, references),
  }).finally(async () => {
    if (cc.microphoneFixture) await page.evaluate(() => Reflect.deleteProperty(navigator.mediaDevices, 'getUserMedia')).catch((error) => log(catalogCleanupFailure('restore the microphone shim', error)));
  });
  return { drive, t0 };
}

export async function prepareCaseTurn(context, step, index, seedCalendar, references) {
  const { demo, browserFixture, cc, vars, dataDir, since } = context;
  await demo?.beforeTurn?.({ index, step });
  if (step.ainsepConnect && browserFixture) { await browserFixture.companion.setConnected(true); return true; }
  if (step.referenceName && browserFixture) {
    const file = cc.fixture.filter((item) => item.as).map((item) => vars[item.as]).find((item) => item?.name === step.referenceName);
    await references.select(file);
    return true;
  }
  if (step.referenceSource && cc.transcriptionFixture) {
    const [file] = query({ dataDir, sql: 'SELECT id FROM library_items WHERE source=? AND created>=? ORDER BY created DESC LIMIT 1',
      params: [step.referenceSource, new Date(since).toISOString()] });
    await references.select(file);
    return true;
  }
  return prepareFixtureTurn(context, step, seedCalendar);
}

async function prepareFixtureTurn({ page, dataDir, state, cc }, step, seedCalendar) {
  if (step.calendarLocal) {
    rememberCalendar(state, await seedCalendar({ page, dataDir, seed: step.calendarLocal }), Boolean(step.calendarLocal.existingTitle));
    return !step.say && !step.reply;
  }
  if (step.feedPublish && cc.feedFixture) { publishFeed(dataDir, step.feedPublish); return true; }
  if (step.computerScreen && cc.computerFixture) { showComputerScreen(dataDir, step.computerScreen); return true; }
  return false;
}

async function checkCase(context, { drive, t0 }) {
  const { page, cc, dataDir, since, base, state, nowElapsed, browserFixture, turns } = context;
  await confirmBrowserIsolation({ page, browserFixture, computerFixture: cc.computerFixture });
  const seconds = Math.round((nowElapsed() - t0) / 100) / 10;
  await sleep(1500);
  const replies = repliesSince({ dataDir, since }).map((r) => r.content);
  const checks = await readCaseChecks(context, drive, replies);
  const { navigation, invokeMetrics } = await caseNavigation(context, drive, checks);
  const failures = await caseMetrics({ ...context, drive, checks, seconds, replies });
  const graded = gradeChecks({ checks, timedOut: drive.timedOut });
  const status = graded.status === PASS && state.fixtureEvidence?.some((x) => x.status === 'owner-required') ? 'owner-required' : graded.status;
  const reason = status === 'owner-required' ? 'Native evidence still required.' : graded.reason;
  const efficiency = await efficiencyFor({ dataDir, since, drive, steps: turns, seconds, failures });
  for (const x of checks) log(`  ${x.pass ? 'ok  ' : 'FAIL'} ${x.name}: ${safeDiagnostic(x.detail, 240)}`);
  return {
    ...base, status, reason, seconds, efficiency, invokeMetrics, navigation, fixtureEvidence: state.fixtureEvidence, knownRed: cc.knownRed, turnTimes: drive.turnTimes, model: drive.model, failedTools: failures.total, known404: failures.known404, failedDetail: failures,
    approvals: drive.approvals, checks, reply: (replies.at(-1) ?? '').slice(0, 1500), shots: drive.shots.map(home),
    browserRecords: browserFixture?.records, browserMode: browserFixture?.mode,
  };
}

async function readCaseChecks({ page, dataDir, cc, civilNow, browserFixture, checkWith, interpolate }, drive, replies) {
  const safetyChecks = browserFixture ? [{ type: 'browserAudit', name: 'origin and tool firewall', operation: 'fixture.policy', count: 0 }] : [];
  const decisions = drive.approvals.filter(({ cardId, kind }) => cardId && ['approved', 'denied'].includes(kind));
  const cardReceipts = decisions.map((decision, index) => {
    const audit = query({ dataDir, sql: "SELECT 1 FROM command_operations WHERE command='chat.answerApproval' AND actor='user' AND state='applied' AND at>=? AND at<? LIMIT 1",
      params: [decision.decisionAt, decisions[index + 1]?.decisionAt ?? civilNow() + 1] }).length > 0;
    const receipt = hasApprovalReceipt({ dataDir, ...decision });
    return { name: 'approval decision receipt', what: decision.kind, pass: audit && receipt,
      detail: `${decision.cardId} via ${decision.via}. Audit: ${audit ? 'recorded' : 'missing'}. Saved ${decision.kind} card outcome: ${receipt ? 'recorded' : 'missing'}.` };
  });
  return [...drive.checkpoints, ...cardReceipts, ...await checkWith([...interpolate(cc.checks), ...safetyChecks], { replies, shots: drive.shots, approvals: drive.approvals, url: page.url(), routes: drive.routes })];
}

async function caseNavigation({ cc, page, dataDir, since }, drive, checks) {
  const navigation = cc.suite === 'nav-matrix' ? {
    reached: checks.every(({ pass }) => pass),
    hash: new URL(page.url()).hash,
  } : undefined;
  const invokeMetrics = ['nav-matrix', 'first-call'].includes(cc.suite) ? await measureInvokes({
    dataDir, since, command: cc.command, successAt: navigation?.reached ? drive.routes.filter(({ actor }) => actor === 'assistant').at(-1)?.at : undefined,
  }) : undefined;
  if (navigation) checks.push({ name: 'invalid calls', what: '0 before successful navigation',
    pass: invokeMetrics.invalid === 0, detail: `${invokeMetrics.invalid} invalid ${navigation.reached ? 'before destination' : 'without confirmed destination'}` });
  return { navigation, invokeMetrics };
}

async function caseMetrics({ dataDir, cc, engine, since, realSince, turns, budget, drive, checks, seconds, replies, demo }) {
  const failures = await collectFailures({ dataDir, since, realSince, engine: turns.some((step) => step.engine) ? 'codex' : engine });
  checks.push({ name: 'failed-tools', what: `<= ${cc.maxFailedTools}`, pass: failures.total <= cc.maxFailedTools, detail: `${failures.total} failed (app ${failures.app}, engine ${failures.engine})${failures.known404 ? `; ${failures.known404} known Jini 404 (check_messages/get_active_context) not counted` : ''}${failures.tools.length ? `: ${failures.tools.join(', ')}` : ''}` });
  checks.push({ name: 'time', what: `<= ${budget}s`, pass: !drive.timedOut && seconds <= budget, detail: `${seconds}s${drive.timedOut ? ' (timed out)' : ''}; turns ${drive.turnTimes.join(', ')}` });
  const secret = secretCheck({ c: cc, dataDir, replies, transcript: drive.transcript });
  if (secret) checks.push(secret);
  await demo?.finish({ drive, checks, since });
  return failures;
}

async function captureCase({ dataDir, key, since, realSince, clock, engine, cc }, { drive }, { checks }) {
  const replies = repliesSince({ dataDir, since }).map(({ content }) => content);
  try {
    const trace = await writeTrace({ directory: path.join(runDir, 'traces', key), dataDir, since, realSince, toCivil: clock?.toCivil, engine, c: cc, replies, drive, checks });
    return { trace: home(trace.file), gaps: trace.gaps };
  } catch (error) {
    log(catalogCleanupFailure('write the case trace', error));
    throw error;
  }
}

async function efficiencyFor(options) {
  try { return await measureEfficiency(options); }
  catch (error) {
    log(catalogCleanupFailure('collect advisory efficiency metrics', error));
    return { unavailable: true };
  }
}

async function failed({ page, r, e, dataDir, state, browserFixture }) {
  const shot = path.join(shotsDir, `${r.c.id}-${r.engine}-${r.attempt}-error.png`);
  await page?.screenshot({ path: shot }).catch(() => {});
  const grade = gradeCaseFailure(e, state);
  log(`  ERROR [${grade.code}] ${grade.error}`);
  const drive = state.toCivil ? { ...state.drive, realSince: state.realSince, toCivil: state.toCivil } : state.drive;
  const trace = await failureTrace({ r, dataDir, since: state.since, drive, error: grade.error });
  const seconds = state.startedAt ? Math.round((state.nowElapsed() - state.startedAt) / 100) / 10 : 0;
  const metrics = await failureMetrics({ r, dataDir, state, drive, seconds });
  const navigation = r.c.suite === 'nav-matrix' ? { reached: false, hash: page && new URL(page.url()).hash } : undefined;
  return failureResult({ r, state, browserFixture, grade, trace, drive, metrics, seconds, navigation, shot });
}

function gradeCaseFailure(error, state) {
  // Failed checkpoints already prove app behavior unless the check itself errored.
  const provenFailure = (state.drive?.checkpoints ?? []).filter(({ pass, detail }) => !pass && !/^check error:/u.test(detail ?? ''))
    .map(({ name, detail }) => `${name}: ${detail}`).join(' / ') || undefined;
  return failureAttempt(error, { phase: state.phase ?? 'setup', pageErrors: state.pageErrors?.messages, provenFailure });
}

async function failureTrace({ r, dataDir, since, drive, error }) {
  if (!dataDir) return undefined;
  try {
    return await writeTrace({ directory: path.join(runDir, 'traces', `${r.c.id}-${r.engine}-${r.attempt}`),
      dataDir, since: since ?? Date.now(), engine: r.engine, c: r.c, error, drive,
      replies: since ? repliesSince({ dataDir, since }).map(({ content }) => content) : [] });
  } catch (cause) {
    log(catalogCleanupFailure('write the trace after the case error', cause));
    return undefined;
  }
}

async function failureMetrics({ r, dataDir, state, drive, seconds }) {
  const { since } = state;
  if (!dataDir || since === undefined) return { efficiency: { unavailable: true } };
  const invokeMetrics = ['nav-matrix', 'first-call'].includes(r.c.suite)
    ? await measureInvokes({ dataDir, since, command: r.c.command }).catch((error) => {
      log(catalogCleanupFailure('collect invoke metrics after the case error', error));
      return undefined;
    }) : undefined;
  const efficiency = drive
    ? await efficiencyFor({ dataDir, since, drive, steps: r.c.turns, seconds, failures: await collectFailures({
      dataDir, since, realSince: state.realSince, engine: drive.turnWindows?.at(-1)?.engine ?? r.engine,
    }).catch((error) => {
      log(catalogCleanupFailure('collect tool failures for efficiency after the case error', error));
      return undefined;
    }) }) : { unavailable: true };
  return { invokeMetrics, efficiency };
}

function failureResult({ r, state, browserFixture, grade, trace, drive, metrics, seconds, navigation, shot }) {
  const pageErrors = state.pageErrors ?? { messages: [], overflow: 0 };
  return { ...metrics, navigation, trace: trace && home(trace.file), gaps: trace?.gaps ?? [{ code: 'f', category: 'Engine or harness problem', evidence: 'Trace unavailable after harness error.', fix: 'Check the host and trace setup logs.' }],
    command: r.c.command, id: r.c.id, page: r.c.page, engine: r.engine, attempt: r.attempt, ...grade,
    pageErrorCount: pageErrors.messages.length + pageErrors.overflow, pageErrorOverflow: pageErrors.overflow,
    checks: drive?.checkpoints ?? [], fixtureEvidence: state.fixtureEvidence, knownRed: r.c.knownRed, seconds, approvals: drive?.approvals ?? [], shots: [home(shot)], ...caseBrowserEvidence(browserFixture) };
}

function caseBrowserEvidence(browserFixture) {
  return { browserRecords: browserFixture?.records, browserMode: browserFixture?.mode };
}

function reportRunFailure(error) {
  const failure = failureAttempt(error, { phase: 'setup' });
  const summary = `[${failure.code}] ${failure.reason}`;
  console.error(`Run aborted: ${summary}`);
  return summary;
}

if (runAsMain) {
let exitCode = 0;
let runError;
try {
  if (!opt['skip-build']) await buildApp({ repo, logFile: path.join(runDir, 'build.log'), log });
  const prepareAinsep = () => buildAinsep({ directory: opt['ainsep-repo'] ?? process.env.DIFM_EVAL_AINSEP_REPO, executable: cloud ? process.env.DIFM_CLOUD_CHROMIUM : undefined, log });
  let ainsepBuild = !demoSuite && runs.some(({ c }) => c.browserFixture && !c.skip) ? prepareAinsep() : undefined;
  if (ainsepBuild) await ainsepBuild;
  chromium = await launchBrowser({ headless: !opt.headed, executable: cloud ? process.env.DIFM_CLOUD_CHROMIUM : undefined, log });
  const reuse = (exceptions) => reuseWatchWindow({ headed: opt.headed, newWindowPerCase: opt['new-window-per-case'], ...exceptions });
  if (opt['shared-data']) {
    const dataDir = await makeDataDir(path.join(runDir, 'data'));
    host = await startHost({ repo, port, dataDir, trace: true, logFile: path.join(runDir, 'host.log'), log });
    const reuseShared = reuse();
    let app;
    for (const r of runs) {
      if (r.c.skip) { attempts.push(await runOne({ ...r })); continue; }
      const state = {};
      let outcome;
      try {
        if (app) state.pageErrors = beginPageErrors(app.page);
        else app = await openApp({ url: host.url, reuse: reuseShared, state });
        await showCaseBanner(app.page, `${r.c.id} · ${r.engine}`, 'Setting up');
        outcome = await runOne({ page: app.page, dataDir, state, serverUrl: host.url, ...r });
      } catch (e) {
        outcome = await failed({ page: app?.page, r, e, dataDir, state });
        if (!opt['keep-open'] && !reuseShared && app) {
          await app.page.reload().catch(() => {});
          await app.page.waitForTimeout(3000);
        }
      } finally {
        if ((opt['keep-open'] || reuseShared) && app) {
          await keepCaseOpen(app.page, r, outcome);
          if (reuseShared) await app.close();
          else await app.close().catch((error) => log(catalogCleanupFailure('close the case window', error)));
          app = undefined;
        }
      }
      attempts.push(outcome);
    }
  } else {
    for (const r of runs) {
      if (r.c.skip) { attempts.push(await runOne({ ...r })); continue; }
      const caseDir = path.join(runDir, 'cases', `${r.c.id}-${r.engine}-${r.attempt}`);
      let closeApp;
      const captureDir = cloud ? path.join(caseDir, 'capture-app') : undefined;
      const reuseCase = reuse({ captureDir, browserFixture: r.c.browserFixture, disabledCalendar: r.c.fixtureRequirements === 'today' });
      let page;
      let dataDir;
      let browserFixture;
      let companion;
      let clock;
      const state = {};
      let outcome;
      try {
        if (cloud) process.env.DIFM_CLOUD_DEMO_CASE = r.c.id;
        dataDir = await makeDataDir(path.join(caseDir, 'data'));
        if (r.c.clock) clock = createDemoClock({ clock: r.c.clock, dataDir, advanceable: r.c.fixtureRequirements === 'reminders' });
        if (r.c.demo) {
          log(`  seeding isolated demo profile for ${r.c.id}`);
          execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/seed-demo.mjs', '--user-data', dataDir],
            { cwd: repo, timeout: 300_000, stdio: 'inherit' });
        }
        if (r.c.browserFixture) {
          ainsepBuild ??= prepareAinsep();
          const build = await ainsepBuild.catch((error) => { throw catalogFixtureRequirementFailure('chrome', error); });
          const now = new Date();
          activeSite = await startBrowserFixture({ date: fill('{{date:+7}}', now), demo: demoSuite });
          browserFixture = { ...activeSite, now, mode: 'ainsep', toReal: clock?.toReal, facts: { ...activeSite.facts, origin: activeSite.origin } };
          activeCompanion = companion = await openAinsep({ build, site: activeSite, c: r.c, caseDir, headed: opt.headed, captureDir: cloud ? path.join(caseDir, 'capture-ainsep') : undefined, log });
          browserFixture.companion = companion;
          browserFixture.facts.upload = companion.upload;
          // Keep setup navigation out of the scenario's request/submission log.
          browserFixture.records.length = 0;
        }
        if (r.c.feedFixture) publishFeed(dataDir, r.c.feedFixture);
        if (r.c.computerFixture) createComputerState(dataDir);
        host = await startHost({ repo, port, dataDir, hostFixtures: {
          ainsep: companion && { origin: browserFixture.origin, root: companion.root },
          reminderRetry: r.c.reminderRetry === true,
          reminder: r.c.fixtureRequirements === 'reminders' ? r.c.id.split('-').at(-1) : undefined,
          feed: Boolean(r.c.feedFixture), computer: Boolean(r.c.computerFixture), transcription: Boolean(r.c.transcriptionFixture),
        }, clock: clock?.launch, chromiumPath: clock && (cloud ? process.env.DIFM_CLOUD_CHROMIUM : bundledChromium()), trace: true, logFile: path.join(caseDir, 'host.log'), log });
        ({ page, close: closeApp } = await openApp({ url: host.url, clock, reminder: r.c.fixtureRequirements === 'reminders',
          reuse: reuseCase, captureDir, state }));
        await showCaseBanner(page, `${r.c.id} · ${r.engine}`, 'Setting up');
        outcome = await runOne({ page, dataDir, state, browserFixture, clock, serverUrl: host.url,
          disabledCompanion: r.c.fixtureRequirements === 'today' ? (options) => runDisabledCalendar({
          ...options, caseDir, r, repo, makeDataDir,
          openApp: cloud ? (params) => openApp({ ...params, captureDir: path.join(caseDir, 'capture-calendar-' + (params.calendarDisabled ? 'disabled' : 'seed')) }) : openApp,
          confirmBrowserIsolation, shotsDir, log, home,
          trackHost: (active) => { companionHost = active; },
        }) : undefined, ...r });
      } catch (e) {
        outcome = await failed({ page, r, e, dataDir, state, browserFixture });
        if (cloud && activeSite && !companion && /Loading of unpacked extensions is disabled by the administrator/u.test(errorMessage(e))) {
          try {
            const fixtureEvidence = await captureChromeSite({ browser: chromium.browser, site: activeSite, caseId: r.c.id,
              dir: path.join(caseDir, 'capture-seed-pages') });
            outcome = unavailableChrome(outcome, fixtureEvidence);
          } catch (error) {
            outcome = mergeCaptureOutcome(outcome, errorMessage(error), 'The unavailable-Chrome capture failed.');
          }
        }
      } finally {
        if (cloud && page && outcome && [FAIL, HARNESS_ERROR, 'error'].includes(outcome.status)) {
          const supplement = r.c.fixtureRequirements === 'sheets' ? captureWorkbookControls
            : r.c.fixtureRequirements === 'docs-new' ? captureDocArtifacts
            : r.c.fixtureRequirements === 'reminders' && outcome.error?.includes('schedule.create started') ? captureReminderControls : undefined;
          if (supplement) {
            try {
              const evidence = await supplement({ c: r.c, page, dataDir, clock });
              outcome.fixtureEvidence = [...(outcome.fixtureEvidence ?? []), evidence];
            } catch (error) {
              outcome.supplementError = catalogFixtureCheckpointFailure(r.c.fixtureRequirements, error);
            }
          }
        }
        await keepCaseOpen(page, r, outcome);
        if (cloud && closeApp) {
          try { await closeApp(); }
          catch (error) { outcome = mergeCaptureOutcome(outcome, errorMessage(error), 'Closing the capture window failed.'); exitCode ||= 1; }
        } else if (reuseCase) await closeApp?.();
        else await closeApp?.().catch((error) => log(catalogCleanupFailure('close the case window', error)));
        await stopHost({ host, port });
        host = undefined;
        await companion?.close().catch((error) => { log(catalogCleanupFailure('close the AINSEP companion', error)); exitCode ||= 1; });
        activeCompanion = undefined;
        if (browserFixture) {
          await browserFixture.close();
          await writeFile(path.join(caseDir, 'browser-records.json'), JSON.stringify(browserRecordSummaries(browserFixture.records), null, 2), { mode: 0o600 });
        }
        activeSite = undefined;
      }
      if (cloud) {
        const { knownRed: _traceabilityOnly, ...result } = outcome;
        const fixtureErrors = await scriptedErrors(dataDir);
        outcome = { ...result, label: cloudLabel, aiStatus: 'not-run', fixtureErrors, captures: await captureManifest(caseDir) };
        if (fixtureErrors.length && [PASS, 'owner-required'].includes(outcome.status)) {
          outcome = { ...outcome, status: FAIL, reason: [outcome.reason, `Scripted fixture errors: ${fixtureErrors.join('; ')}`].filter(Boolean).join(' ') };
        }
        log('  ' + outcome.status.toUpperCase() + ' · ' + cloudLabel);
        if (!outcome.captures.some(({ file }) => file.endsWith('.webm')) || !outcome.captures.some(({ file }) => file.endsWith('.zip'))) {
          outcome = mergeCaptureOutcome(outcome, 'Missing Playwright video or trace.', 'The cloud capture is incomplete.');
        }
        await writeFile(path.join(caseDir, 'result.json'), JSON.stringify(reportAttempt(outcome), null, 2));
      }
      attempts.push(outcome);
    }
  }
} catch (e) {
  runError = reportRunFailure(e);
  exitCode = 1;
} finally {
  await stop();
}

await writeFile(path.join(runDir, 'attempts.json'), JSON.stringify(attempts.map(reportAttempt), null, 2));
if (cloud && hasFailingOutcome({ attempts, failIndividualAttempts: true })) exitCode ||= 1;
if (!cloud && (attempts.length || runError)) {
  const report = await writeReport({ repo, startedAt, options: process.argv.slice(2).filter((argument) => argument.startsWith('--')).map((argument) => argument.split('=', 1)[0]).join(' ') || '(full suite)',
    tier: opt.suite ? `${opt.suite}-${tier}` : tier, attempts, runDir: home(runDir), globalError: runError });
  log(`\nReport: ${report.file}`);
  for (const r of report.rows) log(`${r.status.toUpperCase().padEnd(7)} ${r.id} (${r.engine}) ${passRate(r)} ${r.seconds}s failed-tools ${r.failedTools}`);
  if (opt.summary || opt.suite === 'first-call' || opt.suite === 'nav-matrix') log('\n' + summaryLines(attempts).join('\n'));
  if (report.regressions) log(`${report.regressions} regression(s) against the previous run.`);
  // A mixed pass/fail or pass/harness-error group still exits non-zero; the report keeps them distinct.
  if (hasFailingOutcome({ attempts, rows: report.rows, failIndividualAttempts: true })) exitCode ||= 1;
} else if (cloud && runError) {
  await writeFile(path.join(runDir, 'run-error.json'), JSON.stringify({ error: runError }, null, 2));
}
log(`\nOutcomes: ${summaryLine(attempts)}.`);
process.exit(exitCode);
}
