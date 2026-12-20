#!/usr/bin/env node
// DIFM AI evals use real, multi-turn prompts and grade app outcomes.
// Run in Codex Cloud or by CI workflow dispatch when the owner or coordinator asks.
// Never run automatically on push. Durable state lives in a disposable profile.
// Compatible cases share a host, renderer window and warm runtime in batches.
// --batch-size N (15–30, default 20); --fresh-per-case isolates cases for debugging.
// Between cases, reset and verify tasks, schedules, memory, Office, Library, action
// items, reviews, plugin enablement, chats/drafts, approvals, goals and fixture state.
// See evals/README.md for filters, cloud runtime selection and recovery behavior.
// --keep-open waits for Enter or 60 seconds between cases. Browser cases use a
// disposable AINSEP profile on the local fixture origin.

// Previous usage notes document why verified batch resets replaced bridge-only cleanup.
// The current mode and authorization rules are above.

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

import { captureChromeSite, captureManifest, cloudChromium, cloudLabel, initCloud, scriptedErrors, unavailableChrome } from './lib/demo/cloud.mjs';
import { captureDocArtifacts, captureReminderControls, captureWorkbookControls } from './lib/demo/cloud-supplement.mjs';
import { createDemoFixture } from './lib/demo-fixture.mjs';
import { runDisabledCalendar } from './lib/demo/calendar-companion.mjs';
import { launchProfile, parseBatchSize, planBatches } from './lib/batches.mjs';
import { openApp } from './lib/app-session.mjs';
import { openBatch, prepareBatchCase, verifyBatch } from './lib/batch-session.mjs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { launchBrowser } from './lib/browser.mjs';
import { buildAinsep } from './lib/ainsep.mjs';
import { ainsepTurnControl } from './lib/ainsep-approval.mjs';
import { runChecks, secretCheck } from './lib/checks.mjs';
import { hasApprovalReceipt, hasSettledReply, officeDocumentReference, query, repliesSince } from './lib/db.mjs';
import { readLocalCalendar } from './lib/local-calendar.mjs';
import { bridge, goto, runTurns } from './lib/drive.mjs';
import { hasFailingOutcome, writeReport } from './lib/report.mjs';
import { demoRoutes, fill, loadScenarios, SUITES, selectRuns } from './lib/scenarios.mjs';
import { dropFiles } from './lib/drop-files.mjs';
import { feedUrl, publishFeed } from './fixtures/fake-feed.mjs';
import { createComputerState, showComputerScreen } from './fixtures/fake-computer.mjs';
import { buildApp, FORBIDDEN_PORTS } from './lib/server.mjs';
import { writeTrace } from './lib/trace.mjs';
import { collectFailures } from './lib/tool-failures.mjs';
import { measureEfficiency } from './lib/efficiency.mjs';
import { DEMO_CASE_COUNT } from './lib/demo-metadata.mjs';
import { catalogCleanupFailure, catalogFixtureCheckpointFailure } from './lib/failure.mjs';
import { externalCaseBlocker, requireExternalDriver, externalDriver } from './lib/external-driver.mjs';
import { measureInvokes, summaryLines } from './lib/invoke-metrics.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const { values: opt } = parseArgs({
  options: {
    page: { type: 'string' }, engine: { type: 'string' }, quick: { type: 'boolean', default: false }, stress: { type: 'boolean', default: false },
    'shared-data': { type: 'boolean' }, 'batch-size': { type: 'string', default: '20' }, 'fresh-per-case': { type: 'boolean' }, 'skip-build': { type: 'boolean', default: false },
    repeat: { type: 'string', default: '1' }, case: { type: 'string' }, port: { type: 'string' },
    'data-root': { type: 'string' }, judge: { type: 'string', default: 'claude' }, headed: { type: 'boolean', default: false },
    'new-window-per-case': { type: 'boolean', default: false },
    'keep-open': { type: 'boolean', default: false }, 'real-chrome': { type: 'boolean', default: false },
    suite: { type: 'string' }, summary: { type: 'boolean', default: false }, 'ainsep-repo': { type: 'string' },
    'cloud-fixture': { type: 'boolean', default: false }, list: { type: 'boolean', default: false }, coverage: { type: 'boolean', default: false }, holdout: { type: 'boolean', default: false },
  },
});

const log = (...a) => console.log(...a);
const home = (p) => p.replace(os.homedir(), '~');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cloud = opt['cloud-fixture'];
const batchSize = parseBatchSize(opt['batch-size']);
const fresh = opt['fresh-per-case'] || opt['new-window-per-case'];
if (fresh && opt['shared-data']) throw new Error('Choose either --fresh-per-case or --shared-data.');
if (cloud && (opt.suite !== 'demo' || !opt['skip-build'] || opt.list || opt.headed || opt.engine || opt.repeat !== '1' || externalDriver)) {
  throw new Error('--cloud-fixture requires --suite demo --skip-build with headless Chromium and the scripted fixture engine.');
}
if (externalDriver && opt.engine) throw new Error('JINI_EXTERNAL_DRIVER=1 selects external-driver. Omit --engine.');
if (opt['keep-open'] && !opt.headed) throw new Error('--keep-open requires --headed.');
const demoSuite = opt.suite === 'demo';
const port = Number(opt.port ?? (demoSuite ? 5233 : 5231));
if (FORBIDDEN_PORTS.has(port)) { console.error(`Port ${port} is the owner's. Use another port.`); process.exit(2); }
if (opt.engine && !['claude', 'codex', 'agy', 'opencode'].includes(opt.engine)) { console.error('--engine must be claude, codex, agy or opencode.'); process.exit(2); }
if (opt['real-chrome']) throw new Error('--real-chrome is no longer supported. Evals may use only the disposable browser fixture.');
if (opt.suite !== undefined && !SUITES.includes(opt.suite)) throw new Error(`Choose --suite ${SUITES.join(', ')}.`);
if (demoSuite && (opt.quick || opt.stress || opt.holdout || opt.coverage)) throw new Error(`The demo suite uses all ${DEMO_CASE_COUNT} cases by default. Use --case to select a subset.`);
if (demoSuite && (opt['data-root'] || process.env.DIFM_EVALS_DATA)) throw new Error('The demo suite uses a throwaway system temp root. Unset DIFM_EVALS_DATA and omit --data-root.');
if (demoSuite) opt.engine ??= 'codex';
if (cloud || externalDriver) opt.judge = undefined;
if (['ainsep', 'demo'].includes(opt.suite) && opt.engine && !['claude', 'codex'].includes(opt.engine)) throw new Error(`The AINSEP suite requires Claude Code or Codex. ${opt.engine === 'agy' ? 'Gemini' : 'OpenCode'} cannot enforce per-run browser isolation.`);
if (opt['ainsep-repo'] && !['ainsep', 'demo'].includes(opt.suite)) throw new Error('--ainsep-repo requires --suite ainsep or --suite demo.');
if ([opt.quick, opt.stress, opt.holdout].filter(Boolean).length > 1) { console.error('Choose one of --quick, --stress or --holdout.'); process.exit(2); }
// --case runs are spot checks: tier "case", so they never become the baseline for a quick, stress or core diff.
const tier = opt.case ? 'case' : opt.holdout ? 'holdout' : opt.stress ? 'stress' : opt.quick ? 'quick' : 'core';
const fixturesDir = path.join(repo, 'evals', 'fixtures');
const seeds = JSON.parse(await readFile(path.join(fixturesDir, 'seeds.json'), 'utf8'));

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
const selectedRuns = selectRuns({ cases, suite: opt.suite, allTiers, holdout: opt.holdout, page: opt.page, engine: externalDriver ? 'codex' : opt.engine, quick: opt.quick, stress: opt.stress, only: wanted, repeat: Math.max(1, Number(opt.repeat) || 1) });
const runs = cloud ? selectedRuns.map((run) => ({ ...run, engine: 'claude' })) : selectedRuns;
if (externalDriver) {
  for (const run of runs) {
    run.engine = 'external-driver';
    run.c = { ...run.c, budget: { ...run.c.budget, 'external-driver': run.c.budget.codex } };
  }
}
if (opt.list || !runs.length) {
  for (const r of runs) log(`${r.c.id.padEnd(34)} ${r.engine.padEnd(7)} ${r.c.tier.padEnd(7)} ${r.c.page.padEnd(14)} ${r.c.skip ? `SKIP: ${r.c.skip}` : r.c.holdout ? 'HOLDOUT' : ''}`);
  log(`${cases.length} cases in total; ${runs.length} runs selected.`);
  process.exit(runs.length ? 0 : 1);
}

const cloudRun = Boolean(process.env.CI || process.env.CODEX_CI || process.env.CODEX_SANDBOX || externalDriver);
if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch') {
  throw new Error('AI evals in GitHub Actions require workflow_dispatch.');
}
if (cloudRun && !cloud && !externalDriver) throw new Error('Cloud AI evals require JINI_EXTERNAL_DRIVER=1.');
if (externalDriver) await requireExternalDriver();

const startedAt = new Date().toISOString();
const stamp = startedAt.replace(/[:.]/g, '-').slice(0, 19);
const dataRoot = opt['data-root'] ?? process.env.DIFM_EVALS_DATA ?? path.join(os.tmpdir(), 'difm-evals');
await mkdir(dataRoot, { recursive: true });
const runDir = await mkdtemp(path.join(dataRoot, `run-${stamp}-`));
const shotsDir = path.join(runDir, 'shots');
await mkdir(shotsDir, { recursive: true });
if (cloud) await initCloud({ runDir, repo });
const executable = cloud || cloudRun ? cloudChromium() : undefined;
const batches = planBatches(runs.filter(({ c }) => !c.skip), batchSize, fresh);
const attempts = runs.filter(({ c }) => c.skip).map(({ c, engine, attempt }) => ({
  id: c.id, page: c.page, engine, attempt, command: c.command, status: 'skipped', skip: c.skip,
  checks: [], seconds: 0, batch: null, batchPosition: null, reset: { status: 'skipped' },
}));
log(`${runs.length} runs (${tier} tier, ${batches.length} batches). Artifacts in ${runDir}`);

let chromium, session;
const stop = async () => {
  await session?.close();
  await chromium?.close();
};
process.once('SIGINT', () => { void stop().finally(() => process.exit(130)); });
process.once('SIGTERM', () => { void stop().finally(() => process.exit(143)); });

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
  if (!matchingAinsep({ active, ainsep, browsers, plugins }) || !isolatedBrowserModes(modes) ||
    !isolatedToolProviders({ plugins, servers, computer, computerFixture })) {
    throw new Error('Could not confirm browser isolation for this eval case.');
  }
  await active?.assertIsolated();
}

function matchingAinsep({ active, ainsep, browsers, plugins }) {
  if (plugins?.find(({ id }) => id === 'ainsep')?.enabled !== Boolean(active)) return false;
  if (!active) return ainsep?.enabled === false && ainsep?.browsers === null;
  return ainsep?.installed === true && ainsep?.compatible === true && ainsep?.enabled === true &&
    JSON.stringify(ainsep.browsers) === JSON.stringify(browsers);
}

function isolatedBrowserModes(modes) {
  return modes?.chromeIntegration?.claude === false && modes?.enabled?.['browser-tab'] === false &&
    modes?.permissions?.['browser-tab']?.length === 0 && modes?.active?.['browser-tab'] === undefined;
}

function isolatedToolProviders({ plugins, servers, computer, computerFixture }) {
  return plugins?.find(({ id }) => id === 'browser-tab')?.enabled === false && Array.isArray(servers) &&
    !servers.some((server) => !server.pluginManaged && server.status !== 'disabled') &&
    (computerFixture ? computer?.provider === 'eval-computer' : computer?.native === false);
}

async function seedLocalCalendar({ page, dataDir, seed }) {
  // Seeds the bundled local Calendar through its own bridge, the same path as the Calendar page.
  const { existingTitle, ...input } = seed;
  if (!existingTitle) return bridge({ page, call: 'calendar.request', input: { action: 'create', input } });
  const matches = readLocalCalendar(dataDir).filter(({ title }) => title === existingTitle);
  if (matches.length !== 1) throw new Error('Expected exactly one local Calendar event named ' + existingTitle);
  const { id: eventId, updated } = matches[0];
  return bridge({ page, call: 'calendar.request', input: {
    action: 'update', input: { ...input, eventId, etag: String(updated) },
  } });
}

async function verifyEngine(page, engine) {
  if (engine === 'agy') {
    const { geminiToolsEvalSetupHint } = await import('../apps/desktop/src/contracts/gemini-tools.ts');
    const status = await bridge({ page, call: 'commands.invoke', input: { id: 'agent.geminiToolsStatus', input: {} }, confirmDialogs: false });
    if (status?.state !== 'ready') throw new Error(status?.state === 'setup-required'
      ? geminiToolsEvalSetupHint : 'Gemini tools are unavailable. Check the bridge status in Do It For Me Settings → AI agent before running agy evals.');
  }
}

async function chooseCaseRoute(page, dataDir, cc, vars) {
  if (cc.demo) vars.demo = JSON.parse(await readFile(path.join(dataDir, 'lantern-kelp-demo.json'), 'utf8'));
  let route = cc.route ?? 'chat';
  if (cc.openDemo) {
    const { type, name } = cc.openDemo;
    vars.demoItem = vars.demo[type]?.[name];
    if (!vars.demoItem) throw new Error(`Demo ${type} item not found: ${name}`);
    if (cc.surface === 'dock') route = demoRoutes[type](vars.demoItem);
  }
  // Direct DB fixtures need a first mount after seeding, not a second write of the same hash.
  const seedBeforeMount = cloud && ['docs-pending', 'sheets', 'slides', 'files', 'today'].includes(cc.fixtureRequirements);
  await goto({ page, route: route.includes('{{fixture.') ? 'dashboard'
    : seedBeforeMount ? (route === 'dashboard' ? 'tasks' : 'dashboard') : route });
  return route;
}

function resolveFixtureValue(v, vars) {
  if (typeof v === 'string' && v.startsWith('$')) return v.slice(1).split('.').reduce((o, k) => o?.[k], vars);
  if (Array.isArray(v)) return v.map((item) => resolveFixtureValue(item, vars));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveFixtureValue(x, vars)]));
  return v;
}

async function enableComputerFixture(page) {
  await bridge({ page, call: 'actionModes.request', input: { action: 'toggle', mode: 'computer', enabled: true } });
  const apps = await bridge({ page, call: 'computerUse.request', input: { type: 'apps' }, confirmDialogs: false });
  if (apps.length !== 1 || apps[0]?.id !== 'eval-desk') throw new Error('Refusing a non-fixture computer app.');
  const session = await bridge({ page, call: 'computerUse.request', input: { type: 'start', apps: ['eval-desk'] }, confirmDialogs: false });
  if (!session.active || session.provider !== 'eval-computer') throw new Error('Fake computer grant did not start.');
}

async function seedCaseFixtures({ cc, page, dataDir, demo, vars }) {
  // Fixture steps call the app bridge; `as` names a result so later inputs can say "$name.id".
  await demo?.seed();
  for (const f of cc.fixture) {
    const input = resolveFixtureValue(f.input, vars);
    const result = f.calendarLocal ? await seedLocalCalendar({ page, dataDir, seed: f.calendarLocal })
      : f.drop ? await dropFiles({ page, step: f, fixturesDir, cloud, materializeDocs: cc.fixtureRequirements === 'docs-new' })
      : await bridge({ page, call: f.call, input });
    if (f.as) vars[f.as] = result;
  }
  if (['demo-script-signing-main', 'demo-script-signing-dock'].includes(cc.id) ||
    (cloud && cc.fixtureRequirements === 'signing' && cc.surface === 'main')) {
    await bridge({ page, call: 'library.request', input: { type: 'share', id: vars.sampleLease.id, shared: true } });
  }
  vars.feed = { url: feedUrl };
}

function makeInterpolator(vars) {
  const interpolate = (value) => typeof value === 'string'
    ? value.replace(/\{\{fixture\.([^}]+)\}\}/g, (_, field) => {
      const result = resolveFixtureValue('$' + field, vars);
      if (result === undefined) throw new Error(`Unknown fixture field ${field}.`);
      return String(result);
    })
    : Array.isArray(value) ? value.map(interpolate)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v)])) : value;
  return interpolate;
}

function caseReferences({ page, dataDir, since }) {
  let selectedReference;
  const selectLibraryReference = async (file) => {
    const [chat] = query({ dataDir, db: 'chats', sql: "SELECT conversation_id FROM ai_chat_messages WHERE role='user' AND created_at>=? ORDER BY created_at DESC LIMIT 1", params: [since] });
    if (!file || !chat) throw new Error('Seeded Library references require an existing conversation in this case.');
    selectedReference = 'LIB:' + file.id;
    const input = { conversationId: chat.conversation_id };
    const refs = await bridge({ page, call: 'chat.files.references', input });
    await bridge({ page, call: 'chat.files.saveReferences', input: { ...input, references: [...new Set([...refs.map(({ reference }) => reference), selectedReference])] } });
  };
  return { select: selectLibraryReference, read: ({ referenceDocument }) => referenceDocument
    ? officeDocumentReference({ dataDir, title: referenceDocument }) : selectedReference };
}

async function selectFixtureReference({ step, cc, browserFixture, vars, dataDir, since, references }) {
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
  return false;
}

function prepareTurn({ cc, demo, page, dataDir, browserFixture, vars, since, references }) {
  return async (step, index) => {
    await demo?.beforeTurn?.({ index, step });
    if (step.ainsepConnect && browserFixture) { await browserFixture.companion.setConnected(true); return true; }
    if (await selectFixtureReference({ step, cc, browserFixture, vars, dataDir, since, references })) return true;
    if (step.calendarLocal) {
      await seedLocalCalendar({ page, dataDir, seed: step.calendarLocal });
      return !step.say && !step.reply;
    }
    return runDeviceFixtureStep({ step, cc, dataDir });
  };
}

function runDeviceFixtureStep({ step, cc, dataDir }) {
  if (step.feedPublish && cc.feedFixture) { publishFeed(dataDir, step.feedPublish); return true; }
  if (step.computerScreen && cc.computerFixture) { showComputerScreen(dataDir, step.computerScreen); return true; }
  return false;
}

async function driveCase({ page, cc, turns, engine, state, browserFixture, demo, budget, civilNow, nowElapsed, dataDir, key, vars, since, checkWith }) {
  const t0 = nowElapsed();
  const hardDeadline = t0 + Math.max(budget * 2, 180) * 1000;
  const references = caseReferences({ page, dataDir, since });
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
    selectedReference: references.read,
    beforePrompt: () => confirmBrowserIsolation({ page, browserFixture, computerFixture: cc.computerFixture }),
    beforeTurn: prepareTurn({ cc, demo, page, dataDir, browserFixture, vars, since, references }),
  }).finally(async () => {
    if (cc.microphoneFixture) await page.evaluate(() => Reflect.deleteProperty(navigator.mediaDevices, 'getUserMedia')).catch((error) => log(catalogCleanupFailure('restore the microphone shim', error)));
  });
  return { drive, seconds: Math.round((nowElapsed() - t0) / 100) / 10 };
}

function approvalReceipts({ drive, dataDir, civilNow }) {
  const decisions = drive.approvals.filter(({ cardId, kind }) => cardId && ['approved', 'denied'].includes(kind));
  return decisions.map((decision, index) => {
    const audit = query({ dataDir, sql: "SELECT 1 FROM command_operations WHERE command='chat.answerApproval' AND actor='user' AND state='applied' AND at>=? AND at<? LIMIT 1",
      params: [decision.decisionAt, decisions[index + 1]?.decisionAt ?? civilNow() + 1] }).length > 0;
    const receipt = hasApprovalReceipt({ dataDir, ...decision });
    return { name: 'approval decision receipt', what: decision.kind, pass: audit && receipt,
      detail: `${decision.cardId} via ${decision.via}. Audit: ${audit ? 'recorded' : 'missing'}. Saved ${decision.kind} card outcome: ${receipt ? 'recorded' : 'missing'}.` };
  });
}

async function measureNavigation({ cc, drive, checks, dataDir, since, page }) {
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

async function gradeTools({ cc, turns, engine, drive, dataDir, since, realSince, budget, seconds, checks }) {
  const failures = await collectFailures({ dataDir, since, realSince, engine: turns.some((step) => step.engine) ? 'codex' : engine });
  checks.push({ name: 'failed-tools', what: `<= ${cc.maxFailedTools}`, pass: failures.total <= cc.maxFailedTools, detail: `${failures.total} failed (app ${failures.app}, engine ${failures.engine})${failures.known404 ? `; ${failures.known404} known Jini 404 (check_messages/get_active_context) not counted` : ''}${failures.tools.length ? `: ${failures.tools.join(', ')}` : ''}` });
  checks.push({ name: 'time', what: `<= ${budget}s`, pass: !drive.timedOut && seconds <= budget, detail: `${seconds}s${drive.timedOut ? ' (timed out)' : ''}; turns ${drive.turnTimes.join(', ')}` });
  return failures;
}

async function gradeCase({ cc, turns, engine, drive, dataDir, page, browserFixture, civilNow, checkWith, interpolate, demo, since, realSince, budget, seconds }) {
  await sleep(1500);
  const replies = repliesSince({ dataDir, since }).map((r) => r.content);
  const safetyChecks = browserFixture ? [{ type: 'browserAudit', name: 'origin and tool firewall', operation: 'fixture.policy', count: 0 }] : [];
  const cardReceipts = approvalReceipts({ drive, dataDir, civilNow });
  const checks = [...drive.checkpoints, ...cardReceipts, ...await checkWith([...interpolate(cc.checks), ...safetyChecks], { replies, shots: drive.shots, approvals: drive.approvals, url: page.url(), routes: drive.routes })];
  const { navigation, invokeMetrics } = await measureNavigation({ cc, drive, checks, dataDir, since, page });
  const failures = await gradeTools({ cc, turns, engine, drive, dataDir, since, realSince, budget, seconds, checks });
  const secret = secretCheck({ c: cc, dataDir, replies, transcript: drive.transcript });
  if (secret) checks.push(secret);
  await demo?.finish({ drive, checks, since });
  return { checks, replies, navigation, invokeMetrics, failures };
}

async function caseResult({ base, cc, key, state, clock, engine, browserFixture, dataDir, since, realSince, drive, seconds, turns, grade }) {
  const { replies, checks, failures, invokeMetrics, navigation } = grade;
  const trace = await writeTrace({ directory: path.join(runDir, 'traces', key), dataDir, since, realSince, toCivil: clock?.toCivil, engine, c: cc, replies, drive, checks });
  const status = checks.every((x) => x.pass) ? (state.fixtureEvidence?.some((x) => x.status === 'owner-required') ? 'owner-required' : 'pass') : 'fail';
  const efficiency = await efficiencyFor({ dataDir, since, drive, steps: turns, seconds, failures });
  for (const x of checks) log(`  ${x.pass ? 'ok  ' : 'FAIL'} ${x.name}: ${x.detail.slice(0, 240)}`);
  return {
    ...base, status, seconds, efficiency, invokeMetrics, navigation, fixtureEvidence: state.fixtureEvidence, knownRed: cc.knownRed, turnTimes: drive.turnTimes, model: drive.model, failedTools: failures.total, known404: failures.known404, failedDetail: failures,
    trace: home(trace.file), gaps: trace.gaps, approvals: drive.approvals, checks, reply: (replies.at(-1) ?? '').slice(0, 1500), shots: drive.shots.map(home),
    browserRecords: browserFixture?.records, browserMode: browserFixture?.mode,
  };
}

function fillCase({ c, clock, browserFixture }) {
  if (c.seed && !seeds[c.seed]) throw new Error(`Unknown seed "${c.seed}" (see evals/fixtures/seeds.json).`);
  const fixture = [...(c.seed ? seeds[c.seed] : []), ...(c.fixture ?? [])];
  const now = clock ? new Date(c.clock.now) : browserFixture?.now;
  return fill({ ...c, fixture }, now, browserFixture?.facts);
}

async function setupCase({ page, cc, dataDir, browserFixture, clock, state, engine, disabledCompanion }) {
  await verifyEngine(page, engine);
  await confirmBrowserIsolation({ page, browserFixture, computerFixture: cc.computerFixture });
  const vars = {};
  const route = await chooseCaseRoute(page, dataDir, cc, vars);
  if (cc.calendarWrites && !cc.keepJobApplications) {
    // Keep the Calendar fixture's plugin set stable. The original reason below was specific to external writes.
    /* The job-application task type intentionally makes external tools read-only.
     * Turn it off in Calendar write scenarios against the isolated fake provider. */
    await bridge({ page, call: 'plugins.toggle', input: { id: 'apply-to-jobs', enabled: false } });
  }
  if (cc.computerFixture) await enableComputerFixture(page);
  const demo = clock && createDemoFixture({ c: cc, page, dataDir, clock, vars, browserFixture, state, engine, disabledCompanion, cloud });
  await seedCaseFixtures({ cc, page, dataDir, demo, vars });
  const interpolate = makeInterpolator(vars);
  if (cc.fixture.length || demo) await goto({ page, route: interpolate(route) });
  await demo?.require();
  return { demo, vars, interpolate };
}

async function checkCaseBaseline({ cc, demo, interpolate, checkWith, state }) {
  const baseline = await checkWith(interpolate(cc.baseline ?? []), {});
  if (demo) state.fixtureEvidence.push({ id: 'baseline', status: baseline.every(({ pass }) => pass) ? 'verified' : 'failed', detail: baseline });
  if (baseline.some(({ pass }) => !pass)) throw new Error(`Invalid fixture baseline: ${baseline.filter(({ pass }) => !pass).map(({ name, detail }) => name + ' ' + detail).join('; ')}`);
}

async function runOne({ page, dataDir, c, engine, attempt, state, browserFixture, clock, disabledCompanion }) {
  const key = `${c.id}-${engine}-${attempt}`;
  const base = { id: c.id, page: c.page, engine, attempt, command: c.command };
  const cc = fillCase({ c, clock, browserFixture });
  const budget = cc.budget[cloud ? 'codex' : engine];
  const civilNow = clock?.now ?? Date.now;
  const nowElapsed = clock ? () => performance.now() : Date.now;
  Object.assign(state, { startedAt: nowElapsed(), nowElapsed, toCivil: clock?.toCivil });
  log(`\n[${key}] ${cc.title ?? ''}`);
  const { demo, vars, interpolate } = await setupCase({ page, cc, dataDir, browserFixture, clock, state, engine, disabledCompanion });
  const turns = interpolate(cc.turns);
  if (cc.microphoneFixture) await installMicrophoneFixture(page);
  const since = state.since = civilNow();
  const realSince = state.realSince = Date.now();
  const snapshots = new Map();
  const checkWith = (checks, extra) => runChecks({ c: { checks, turns }, page, dataDir, browserFixture,
    since, startingEngine: engine, snapshots, judgeEngine: opt.judge, log, ...extra });
  await checkCaseBaseline({ cc, demo, interpolate, checkWith, state });
  const { drive, seconds } = await driveCase({ page, cc, turns, engine, state, browserFixture, demo, budget,
    civilNow, nowElapsed, dataDir, key, vars, since, checkWith });
  await confirmBrowserIsolation({ page, browserFixture, computerFixture: cc.computerFixture });
  const grade = await gradeCase({ cc, turns, engine, drive, dataDir, page, browserFixture, civilNow, checkWith,
    interpolate, demo, since, realSince, budget, seconds });
  return caseResult({ base, cc, key, state, clock, engine, browserFixture, dataDir, since, realSince, drive, seconds, turns, grade });
}

async function efficiencyFor(options) {
  try { return await measureEfficiency(options); }
  catch (error) {
    log(catalogCleanupFailure('collect advisory efficiency metrics', error));
    return { unavailable: true };
  }
}

async function failed({ page, r, e, dataDir, state, browserFixture }) {
  log(`  ERROR ${e.message.replace(/\s+/g, ' ').slice(0, 600)}`);
  const shot = path.join(shotsDir, `${r.c.id}-${r.engine}-${r.attempt}-error.png`);
  await page?.screenshot({ path: shot }).catch(() => {});
  const { since } = state;
  const drive = state.toCivil ? { ...state.drive, realSince: state.realSince, toCivil: state.toCivil } : state.drive;
  const trace = dataDir && await writeTrace({ directory: path.join(runDir, 'traces', `${r.c.id}-${r.engine}-${r.attempt}`),
    dataDir, since: since ?? Date.now(), engine: r.engine, c: r.c, error: e.message, drive,
    replies: since ? repliesSince({ dataDir, since }).map(({ content }) => content) : [] }).catch(() => undefined);
  const invokeMetrics = dataDir && since !== undefined && ['nav-matrix', 'first-call'].includes(r.c.suite)
    ? await measureInvokes({ dataDir, since, command: r.c.command }).catch((error) => {
      log(catalogCleanupFailure('collect invoke metrics after the case error', error));
      return undefined;
    }) : undefined;
  const navigation = r.c.suite === 'nav-matrix' ? { reached: false, hash: page && new URL(page.url()).hash } : undefined;
  const seconds = state.startedAt ? Math.round((state.nowElapsed() - state.startedAt) / 100) / 10 : 0;
  const efficiency = dataDir && since !== undefined && drive
    ? await efficiencyFor({ dataDir, since, drive, steps: r.c.turns, seconds, failures: await collectFailures({
      dataDir, since, realSince: state.realSince, engine: drive.turnWindows?.at(-1)?.engine ?? r.engine,
    }).catch((error) => {
      log(catalogCleanupFailure('collect tool failures for efficiency after the case error', error));
      return undefined;
    }) }) : { unavailable: true };
  return { invokeMetrics, efficiency, navigation, trace: trace && home(trace.file), gaps: trace?.gaps ?? [{ code: 'f', category: 'Engine or harness problem', evidence: 'Trace unavailable after harness error.', fix: 'Check the host and trace setup logs.' }],
    command: r.c.command, id: r.c.id, page: r.c.page, engine: r.engine, attempt: r.attempt, status: 'error', error: e.message.replace(/\s+/g, ' ').slice(0, 600), checks: drive?.checkpoints ?? [], fixtureEvidence: state.fixtureEvidence, knownRed: r.c.knownRed, seconds, approvals: drive?.approvals ?? [], shots: [home(shot)], browserRecords: browserFixture?.records, browserMode: browserFixture?.mode };
}

async function runBatchCase({ r, state, current, caseDir }) {
  const { app: { page }, dataDir, browserFixture, clock, disabled } = current;
  await prepareBatchCase({ session: current, r, cloud, publishFeed, createComputerState });
  await showCaseBanner(page, `${r.c.id} · ${r.engine}`, 'Setting up');
  const disabledCompanion = disabled && (({ engine }) => runDisabledCalendar({
    session: disabled, r, engine, confirmBrowserIsolation, shotsDir, log,
    captureDir: cloud ? path.join(caseDir, 'capture-calendar-disabled') : undefined,
  }));
  const originalZone = process.env.TZ;
  if (clock) process.env.TZ = clock.timeZone;
  try {
    return await runOne({ page, dataDir, state, browserFixture, clock, disabledCompanion, ...r });
  } finally {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
  }
}

async function cloudCaseError({ r, e, caseDir, outcome }) {
  const site = e.fixtureSite;
  if (!site) return outcome;
  try {
    if (!/Loading of unpacked extensions is disabled by the administrator/u.test(e.message)) return outcome;
    const evidence = await captureChromeSite({ browser: chromium.browser, site, caseId: r.c.id, dir: path.join(caseDir, 'capture-seed-pages') });
    return unavailableChrome(outcome, evidence);
  } catch (error) {
    return { ...outcome, status: 'error', captureError: error.message };
  } finally {
    await site.close();
  }
}

function cloudSupplement({ c, outcome }) {
  if (c.fixtureRequirements === 'sheets') return captureWorkbookControls;
  if (c.fixtureRequirements === 'docs-new') return captureDocArtifacts;
  if (c.fixtureRequirements === 'reminders' && outcome.error?.includes('schedule.create started')) return captureReminderControls;
}

async function recordCloudEvidence({ r, current, caseDir, outcome }) {
  const { knownRed: _traceabilityOnly, ...result } = outcome;
  const fixtureErrors = [...await scriptedErrors(current?.dataDir), ...await scriptedErrors(current?.disabled?.dataDir)];
  const response = { ...result, label: cloudLabel, aiStatus: 'not-run', fixtureErrors, captures: await captureManifest(caseDir) };
  if (fixtureErrors.length && response.status !== 'error') response.status = 'fail';
  const supplement = current && ['fail', 'error'].includes(response.status) && cloudSupplement({ c: r.c, outcome });
  if (supplement) {
    try {
      const evidence = await supplement({ c: r.c, page: current.app.page, dataDir: current.dataDir, clock: current.clock });
      response.fixtureEvidence = [...(response.fixtureEvidence ?? []), evidence];
    } catch (error) {
      response.supplementError = catalogFixtureCheckpointFailure(r.c.fixtureRequirements, error);
    }
  }
  return response;
}

async function recordReset({ current, next, outcome }) {
  if (fresh) return { status: 'fresh-profile' };
  if (externalDriver && outcome.status === 'not-runnable' && !current) return { status: 'skipped' };
  if (!current) return { status: 'failed', leftovers: [outcome.error ?? 'App startup failed.'] };
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve(['Reset or leftover check timed out.']), 45_000);
  });
  try {
    const leftovers = await Promise.race([verifyBatch(current, next), deadline]);
    return { status: leftovers.length ? 'failed' : 'clean', leftovers };
  } catch (error) {
    return { status: 'failed', leftovers: [error.message] };
  } finally {
    clearTimeout(timer);
  }
}

async function recordCaseBrowserEvidence({ current, outcome, caseDir }) {
  const records = current?.browserFixture?.records.slice();
  if (!records) return;
  outcome.browserRecords = records;
  await writeFile(path.join(caseDir, 'browser-records.json'), JSON.stringify(records, null, 2), { mode: 0o600 });
}

async function finishCaseCapture({ app, capture, outcome }) {
  if (!capture) return;
  try { await app.stopCaseCapture(capture); }
  catch (error) { Object.assign(outcome, { status: 'error', captureError: error.message }); }
}

async function failedCase({ current, r, e, state, caseDir }) {
  const outcome = await failed({ page: current?.app.page, r, e, dataDir: current?.dataDir, state, browserFixture: current?.browserFixture });
  return cloud ? cloudCaseError({ r, e, caseDir, outcome }) : outcome;
}

async function executeCase({ r, caseDir, getSession }) {
  const blocked = externalDriver && externalCaseBlocker(r.c);
  if (blocked) return { id: r.c.id, page: r.c.page, engine: r.engine, attempt: r.attempt,
    status: 'not-runnable', error: blocked, checks: [], seconds: 0 };
  const state = {};
  let current, capture, outcome;
  try {
    current = await getSession();
    capture = await startCaseCapture(current.app, caseDir, r.c.id);
    outcome = await runBatchCase({ r, state, current, caseDir });
  } catch (e) {
    outcome = await failedCase({ current, r, e, state, caseDir });
  }
  if (cloud) outcome = await recordCloudEvidence({ r, current, caseDir, outcome });
  await keepCaseOpen(current?.app.page, r, outcome);
  await finishCaseCapture({ app: current?.app, capture, outcome });
  await recordCaseBrowserEvidence({ current, outcome, caseDir });
  return outcome;
}

async function startCaseCapture(app, caseDir, id) {
  if (!app.startCaseCapture) return;
  const directory = path.join(caseDir, 'capture-app');
  await mkdir(directory);
  await app.startCaseCapture(id);
  return directory;
}

async function finishBatch(current, results) {
  const cleanupError = await current?.close().catch((error) => error.message);
  if (cleanupError) {
    for (const { outcome } of results) Object.assign(outcome, { status: 'error', captureError: cleanupError });
  }
  if (!cloud) return;
  const shared = current ? await captureManifest(current.directory) : [];
  for (const { caseDir, outcome } of results) {
    outcome.captures = [...await captureManifest(caseDir), ...shared];
    flagMissingCapture(outcome);
    await writeFile(path.join(caseDir, 'result.json'), JSON.stringify(outcome, null, 2));
  }
}

function flagMissingCapture(outcome) {
  if (outcome.status === 'error' || outcome.status === 'not-runnable') return;
  if (outcome.captures.some(({ file }) => file.endsWith('.webm')) && outcome.captures.some(({ file }) => file.endsWith('.zip'))) return;
  Object.assign(outcome, { status: 'error', captureError: 'Missing Playwright video or trace.' });
}

async function runBatch({ group, batch, options }) {
  const results = [];
  let generation = 1;
  const getSession = async (r) => {
    if (!chromium?.browser.isConnected()) chromium = await launchBrowser({ headless: !opt.headed, executable, log });
    session ??= await openBatch({ r, profile: launchProfile(r), options,
      directory: path.join(runDir, 'cases', `batch-${batch}-session-${generation}`) });
    return session;
  };
  try {
    for (const [index, r] of group.entries()) {
      const caseDir = path.join(runDir, 'cases', `${r.c.id}-${r.engine}-${r.attempt}`);
      await mkdir(caseDir, { recursive: true });
      const outcome = await executeCase({ r, caseDir, getSession: () => getSession(r) });
      const reset = await recordReset({ current: session, next: group[index + 1], outcome });
      Object.assign(outcome, { batch, batchPosition: index + 1, session: generation, reset });
      results.push({ caseDir, outcome });
      attempts.push(outcome);
      if (reset.status === 'failed') {
        log(`  Batch ${batch}, case ${index + 1}: reset failed (${reset.leftovers.join(' | ')}).`);
        if (group[index + 1]) log('  Starting a fresh session for the next case in this batch.');
        await finishBatch(session, results.splice(0));
        session = undefined;
        generation++;
      }
    }
  } finally {
    try { await finishBatch(session, results); }
    finally { session = undefined; }
  }
}

let exitCode = 0;
try {
  if (!opt['skip-build']) await buildApp({ repo, logFile: path.join(runDir, 'build.log'), log });
  let ainsepBuild;
  const prepareAinsep = () => ainsepBuild ??= buildAinsep({
    directory: opt['ainsep-repo'] ?? process.env.DIFM_EVAL_AINSEP_REPO, executable, log,
  });
  const options = { repo, port, prepareAinsep, headed: opt.headed, executable, cloud, batchReset: !fresh, log,
    openApp: (input) => openApp({ ...input, browser: chromium.browser, settle, log }) };
  for (const [index, group] of batches.entries()) await runBatch({ group, batch: index + 1, options });
} catch (e) {
  console.error(`Run aborted: ${e.message}`);
  exitCode = 1;
} finally {
  await stop();
}

await writeFile(path.join(runDir, 'attempts.json'), JSON.stringify(attempts, null, 2));
if (attempts.some(({ reset, status }) => reset.status === 'failed' || status === 'not-runnable')) exitCode ||= 1;
if (cloud && hasFailingOutcome({ attempts, failIndividualAttempts: true })) exitCode ||= 1;
if (attempts.length && !cloud) {
  const report = await writeReport({ repo, startedAt, options: process.argv.slice(2).join(' ') || '(full suite)',
    tier: opt.suite ? `${opt.suite}-${tier}` : tier, attempts, runDir: home(runDir) });
  log(`\nReport: ${report.file}`);
  for (const r of report.rows) log(`${r.status.toUpperCase().padEnd(7)} ${r.id} (${r.engine}) ${r.passed}/${r.runs} ${r.seconds}s failed-tools ${r.failedTools}`);
  if (opt.summary || opt.suite === 'first-call' || opt.suite === 'nav-matrix') log('\n' + summaryLines(attempts).join('\n'));
  if (report.regressions) log(`${report.regressions} regression(s) against the previous run.`);
  if (hasFailingOutcome({ attempts, rows: report.rows, failIndividualAttempts: demoSuite })) exitCode ||= 1;
}
process.exit(exitCode);
