#!/usr/bin/env node
// DIFM AI evals: real prompts to the in-app assistant, graded on outcomes.
// Usage: npm run evals -- [--page todos] [--engine claude|codex] [--quick | --stress | --holdout] [--repeat 3] [--case id,id]
//                         [--suite ainsep --ainsep-source DIR] [--port 5231] [--data-root DIR] [--judge claude|codex] [--headed] [--shared-data] [--list]
// Browser cases use only a disposable DIFM companion tab on the local fixture origin.
// Every case gets a fresh data dir and a fresh app host by default; --shared-data keeps one data dir
// for the whole run and resets it through the bridge between cases (faster, but leaks docs, Library
// files, action items and plugin states from case to case).
// Runs ONLY when the owner or the coordinator asks. Never in CI, in Codex Cloud, or automatically.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { launchBrowser } from './lib/browser.mjs';
import { openAinsep, stageAinsep } from './lib/ainsep.mjs';
import { startAinsepSite } from './fixtures/ainsep-sites/index.mjs';
import { openCompanion } from './lib/companion.mjs';
import { runChecks, secretCheck } from './lib/checks.mjs';
import { hasSettledReply, query, repliesSince } from './lib/db.mjs';
import { bridge, confirmAppDialog, goto, runTurns } from './lib/drive.mjs';
import { writeReport } from './lib/report.mjs';
import { demoRoutes, fill, loadScenarios, selectRuns } from './lib/scenarios.mjs';
import { buildFile } from './lib/fixture-files.mjs';
import { feedUrl, publishFeed } from './fixtures/fake-feed.mjs';
import { createComputerState, showComputerScreen } from './fixtures/fake-computer.mjs';
import { editFakeCalendar } from './fixtures/fake-calendar.mjs';
import { startBrowserFixture } from './fixtures/browser-site.mjs';
import { buildApp, FORBIDDEN_PORTS, startHost, stopHost, stopTree } from './lib/server.mjs';
import { writeTrace } from './lib/trace.mjs';
import { collectFailures } from './lib/tool-failures.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const { values: opt } = parseArgs({
  options: {
    suite: { type: 'string' }, 'ainsep-source': { type: 'string' }, page: { type: 'string' }, engine: { type: 'string' }, quick: { type: 'boolean', default: false }, stress: { type: 'boolean', default: false },
    'shared-data': { type: 'boolean', default: false }, 'skip-build': { type: 'boolean', default: false },
    repeat: { type: 'string', default: '1' }, case: { type: 'string' }, port: { type: 'string', default: '5231' },
    'data-root': { type: 'string' }, judge: { type: 'string', default: 'claude' }, headed: { type: 'boolean', default: false },
    'real-chrome': { type: 'boolean', default: false },
    list: { type: 'boolean', default: false }, coverage: { type: 'boolean', default: false }, holdout: { type: 'boolean', default: false },
  },
});

const log = (...a) => console.log(...a);
const home = (p) => p.replace(os.homedir(), '~');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!opt.list && !opt.coverage && (process.env.CI || process.env.CODEX_CI || process.env.CODEX_SANDBOX)) {
  console.error('The AI evals never run in CI or Codex Cloud. Run them locally when the owner or coordinator asks.');
  process.exit(2);
}
if (opt.suite !== undefined && opt.suite !== 'ainsep') throw new Error('Unknown --suite. Use --suite ainsep or omit it.');
const ainsepSuite = opt.suite === 'ainsep';
if (!ainsepSuite && opt['ainsep-source']) throw new Error('--ainsep-source requires --suite ainsep.');
if (ainsepSuite && opt['data-root']) throw new Error('AINSEP run artifacts must start under the system temporary directory.');
if (ainsepSuite && opt.judge !== 'claude') throw new Error('AINSEP uses the tool-free Claude judge for wording only.');
if (ainsepSuite && opt['shared-data']) throw new Error('AINSEP always uses a fresh profile and host per case.');
const port = Number(opt.port);
if (FORBIDDEN_PORTS.has(port)) { console.error(`Port ${port} is the owner's. Use another port.`); process.exit(2); }
if (opt.engine && !['claude', 'codex'].includes(opt.engine)) { console.error('--engine must be claude or codex.'); process.exit(2); }
if (opt['real-chrome']) throw new Error('--real-chrome is no longer supported. Evals may use only the disposable browser fixture.');
if ([opt.quick, opt.stress, opt.holdout].filter(Boolean).length > 1) { console.error('Choose one of --quick, --stress or --holdout.'); process.exit(2); }
// --case runs are spot checks: tier "case", so they never become the baseline for a quick, stress or core diff.
const baseTier = opt.case ? 'case' : opt.holdout ? 'holdout' : opt.stress ? 'stress' : opt.quick ? 'quick' : 'core';
const tier = ainsepSuite ? 'ainsep-' + baseTier : baseTier;
const fixturesDir = path.join(repo, 'evals', 'fixtures');
const seeds = JSON.parse(await readFile(path.join(fixturesDir, 'seeds.json'), 'utf8'));

const allCases = await loadScenarios({ dir: path.join(repo, 'evals', 'scenarios') });
if (opt.coverage) {
  const { writeCoverage } = await import('./lib/coverage.mjs');
  process.exit(await writeCoverage({ repo, cases: allCases }) ? 0 : 1);
}
const cases = allCases.filter((c) => (c.suite === 'ainsep') === ainsepSuite);
for (const selector of opt.case?.split(',') ?? []) {
  const id = selector.split(':')[0];
  if (!cases.some((c) => c.id === id)) throw new Error(`Case ${id} is not in the selected suite.`);
}
const allTiers = opt.list && !opt.quick && !opt.stress && !opt.holdout;
const runs = selectRuns({ cases, allTiers, holdout: opt.holdout, page: opt.page, engine: opt.engine, quick: opt.quick, stress: opt.stress, only: opt.case?.split(','), repeat: Math.max(1, Number(opt.repeat) || 1) });
if (opt.list || !runs.length) {
  for (const r of runs) log(`${r.c.id.padEnd(34)} ${r.engine.padEnd(7)} ${r.c.tier.padEnd(7)} ${r.c.page.padEnd(14)} ${r.c.skip ? `SKIP: ${r.c.skip}` : r.c.holdout ? 'HOLDOUT' : ''}`);
  log(`${cases.length} cases in total; ${runs.length} runs selected.`);
  process.exit(runs.length ? 0 : 1);
}

if (opt['shared-data'] && runs.some(({ c }) => c.demo || c.calendarFixture || c.browserFixture || c.computerFixture || c.feedFixture || c.transcriptionFixture)) {
  throw new Error('Demo and host-fixture cases require per-case data directories.');
}
if (runs.some(({ c }) => c.browserFixture) && opt.headed) throw new Error('Browser fixtures require a headless eval app.');

if (ainsepSuite && !opt['ainsep-source']) throw new Error('Pass the pinned upstream Git checkout via --ainsep-source DIR.');
const startedAt = new Date().toISOString();
const stamp = startedAt.replace(/[:.]/g, '-').slice(0, 19);
const dataRoot = ainsepSuite ? await mkdtemp(path.join(os.tmpdir(), 'difm-ainsep-'))
  : opt['data-root'] ?? process.env.DIFM_EVALS_DATA ?? path.join(os.tmpdir(), 'difm-evals');
await mkdir(dataRoot, { recursive: true });
const runDir = await mkdtemp(path.join(realpathSync(dataRoot), `run-${stamp}-`));
const shotsDir = path.join(runDir, 'shots');
await mkdir(shotsDir, { recursive: true });
log(`${runs.length} runs (${tier} tier, ${opt['shared-data'] ? 'one shared data dir' : 'fresh data dir per case'}). Artifacts in ${runDir}`);

// The app resolves its data dir with realpath; the Codex session filter compares against it.
async function makeDataDir(dir) { await mkdir(dir, { recursive: true }); return realpathSync(dir); }

let host;
let chromium;
let activeAinsep;
let activeSite;
const attempts = [];
const stop = async () => {
  await activeAinsep?.close().catch(() => {});
  await activeSite?.close().catch(() => {});
  await chromium?.browser.close().catch(() => {});
  await chromium?.server.close().catch(() => {});
  await stopTree({ pid: chromium?.pid, log });
  await stopHost({ host, port, log });
};
process.once('SIGINT', () => { void stop().then(() => process.exit(130)); });
process.once('SIGTERM', () => { void stop().then(() => process.exit(143)); });

async function settle({ page }) {
  await page.keyboard.press('Escape').catch(() => {});
  // A fresh data dir starts on the workspace setup screen; skip it the way a user would.
  for (const name of [/^Skip( for now| setup)?$/i, /^(Get started|Start|Done|Finish)$/i]) {
    const b = page.getByRole('button', { name }).first();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(800); }
  }
}

/** Opens the app in a new browser context (fresh localStorage) and skips first-run screens. */
async function openApp({ url }) {
  const context = await chromium.browser.newContext({ viewport: { width: 1440, height: 900 }, ...(ainsepSuite && { serviceWorkers: 'block' }) });
  const host = new URL(url);
  const localOrigins = new Set([host.origin, `http://127.0.0.1:${host.port}`]);
  await context.route(/^https?:/iu, (route) => localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  // The first load of a fresh host compiles the renderer through Vite; under load that can take minutes.
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await page.waitForFunction(() => Boolean(window.difm), null, { timeout: 180_000 });
  // A fresh data dir scans the installed engines on start; wait until Claude Code or Codex is listed.
  await page.waitForFunction(async () => (await window.difm.chat.listAgents()).some((a) => a.available), null, { timeout: 90_000, polling: 1000 }).catch(() => log('  no engine listed yet'));
  await page.waitForTimeout(1500);
  await settle({ page });
  return { context, page };
}

/** Drops seed files into the Library like a user would; `office: true` also opens a .docx/.csv as a Doc or Sheet. */
async function dropFiles({ page, step }) {
  const files = step.drop.map((spec) => buildFile({ spec, fixturesDir }));
  let done = false;
  const pending = page.evaluate(async ({ files }) => {
    const list = files.map((f) => new File([Uint8Array.from(atob(f.b64), (ch) => ch.charCodeAt(0))], f.name, { type: f.type }));
    return window.difm.library.drop({ files: list });
  }, { files }).finally(() => { done = true; });
  pending.catch(() => {});
  while (!done) { await sleep(400); if (!done) await confirmAppDialog({ page }); }
  const result = await pending;
  if (result.failed?.length) throw new Error(`Seed import failed: ${result.failed.map((f) => `${f.name}: ${f.message}`).join('; ')}`);
  const found = [];
  for (const f of files) {
    const stem = f.name.replace(/\.[^.]+$/, '');
    const pageOf = await bridge({ page, call: 'library.request', input: { type: 'list', filter: { query: stem, limit: 20 } } });
    const item = pageOf.items.find((i) => i.name === f.name || i.name.startsWith(stem));
    if (!item) throw new Error(`Seed file ${f.name} did not show up in the Library.`);
    const spec = step.drop.find((d) => d.name === f.name);
    if (spec.tags) await bridge({ page, call: 'library.request', input: { type: 'tags', id: item.id, tags: spec.tags } });
    found.push(step.office ? await bridge({ page, call: 'views.request', input: { type: 'office', command: { type: 'library', id: item.id } } }) : { ...item, key: `library:${item.id}` });
  }
  return found.length === 1 ? found[0] : found;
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
  const step = async (name, fn) => { try { await fn(); } catch (e) { problems.push(`${name}: ${e.message.split('\n')[0]}`); } };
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

async function confirmBrowserIsolation({ page, browserFixture, computerFixture, ainsep, initialize = false }) {
  const call = (call, input) => bridge({ page, call, input, confirmDialogs: false });
  if (initialize) {
    const enabled = await call('commands.invoke', { id: 'action.chromeIntegration', input: { engine: 'claude', enabled: false } });
    if (enabled !== false) throw new Error('Could not disable Claude in Chrome.');
    if (!ainsep) await call('plugins.toggle', { id: 'ainsep', enabled: false });
    const [plugins, servers] = await Promise.all([call('plugins.list'), call('mcp.list')]);
    if (plugins?.find((plugin) => plugin.id === 'ainsep')?.enabled !== Boolean(ainsep) || !Array.isArray(servers) ||
      servers.some((server) => !server.pluginManaged && server.status !== 'disabled')) {
      throw new Error('Unexpected AINSEP or personal MCP configuration.');
    }
  }
  await ainsep?.assertIsolation();
  const [modes, ainsepStatus, computer] = await Promise.all([
    call('actionModes.request', { action: 'state' }),
    call('commands.invoke', { id: 'browser.ainsep_status', input: {} }),
    call('computerUse.request', { type: 'state' }),
  ]);
  const origin = ainsep ? undefined : browserFixture?.origin;
  const connected = ainsepStatus?.browsers;
  const expectedAinsep = ainsep ? ainsepStatus?.enabled === true && ainsepStatus.compatible === true &&
    (ainsep.disconnected() ? Array.isArray(connected) && !connected.length : JSON.stringify(connected) === '["chrome-for-testing"]')
    : ainsepStatus?.enabled === false && connected === null;
  const allowed = modes?.permissions?.['browser-tab'];
  const active = modes?.active?.['browser-tab'];
  if (modes?.chromeIntegration?.claude !== false || !expectedAinsep ||
    !Array.isArray(allowed) || allowed.some((target) => target !== origin) ||
    (active !== undefined && active !== origin) ||
    (initialize && (modes?.enabled?.['browser-tab'] !== Boolean(origin) || active !== origin)) ||
    (!origin && modes?.enabled?.['browser-tab'] !== false) ||
    (computerFixture ? computer?.provider !== 'eval-computer' : computer?.native !== false)) {
    throw new Error('Could not confirm browser isolation for this eval case.');
  }
}

async function runOne({ page, dataDir, c, engine, attempt, state = {}, browserFixture, ainsep }) {
  const key = `${c.id}-${engine}-${attempt}`;
  const base = { id: c.id, page: c.page, engine, attempt };
  if (c.skip) return { ...base, status: 'skipped', skip: c.skip, checks: [], seconds: 0 };
  if (c.seed && !seeds[c.seed]) throw new Error(`Unknown seed "${c.seed}" (see evals/fixtures/seeds.json).`);
  const cc = fill({ ...c, fixture: [...(c.seed ? seeds[c.seed] : []), ...(c.fixture ?? [])] }, browserFixture?.now, browserFixture?.facts);
  const budget = cc.budget[engine];
  log(`\n[${key}] ${cc.title ?? ''}`);
  await settle({ page });
  if (ainsep) await bridge({ page, call: 'appData.saveDisplay', input: { locale: 'en' }, confirmDialogs: false });
  await confirmBrowserIsolation({ page, browserFixture, ainsep, computerFixture: cc.computerFixture, initialize: true });
  if (opt['shared-data'] && cc.reset !== false) await resetState({ page });
  const vars = {};
  if (cc.demo) vars.demo = JSON.parse(await readFile(path.join(dataDir, 'lantern-kelp-demo.json'), 'utf8'));
  let route = cc.route ?? 'chat';
  if (cc.openDemo) {
    const { type, name } = cc.openDemo;
    vars.demoItem = vars.demo[type]?.[name];
    if (!vars.demoItem) throw new Error(`Demo ${type} item not found: ${name}`);
    if (cc.surface === 'dock') route = demoRoutes[type](vars.demoItem);
  }
  await goto({ page, route });
  // Fixture steps call the app bridge; `as` names a result so later inputs can say "$name.id".
  const resolve = (v) => typeof v === 'string' && v.startsWith('$') ? v.slice(1).split('.').reduce((o, k) => o?.[k], vars)
    : Array.isArray(v) ? v.map(resolve) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)])) : v;
  if (cc.calendarWrites && !cc.keepJobApplications) {
    if (!cc.demo && !cc.calendarFixture) throw new Error('Calendar write fixtures require the fake Calendar provider.');
    // The job-application task type intentionally makes external tools read-only.
    // Turn it off in Calendar write scenarios against the isolated fake provider.
    await bridge({ page, call: 'plugins.toggle', input: { id: 'apply-to-jobs', enabled: false } });
  }
  if (cc.computerFixture) {
    await bridge({ page, call: 'actionModes.request', input: { action: 'toggle', mode: 'computer', enabled: true } });
    const apps = await bridge({ page, call: 'computerUse.request', input: { type: 'apps' }, confirmDialogs: false });
    if (apps.length !== 1 || apps[0]?.id !== 'eval-desk') throw new Error('Refusing a non-fixture computer app.');
    const session = await bridge({ page, call: 'computerUse.request', input: { type: 'start', apps: ['eval-desk'] }, confirmDialogs: false });
    if (!session.active || session.provider !== 'eval-computer') throw new Error('Fake computer grant did not start.');
  }
  for (const f of cc.fixture) {
    const result = f.drop ? await dropFiles({ page, step: f }) : await bridge({ page, call: f.call, input: resolve(f.input) });
    if (f.as) vars[f.as] = result;
  }
  if (cc.fixture.length) await goto({ page, route });
  vars.feed = { url: feedUrl };
  const interpolate = (value) => typeof value === 'string'
    ? value.replace(/\{\{fixture\.([^}]+)\}\}/g, (_, field) => {
      const result = resolve('$' + field);
      if (result === undefined) throw new Error(`Unknown fixture field ${field}.`);
      return String(result);
    })
    : Array.isArray(value) ? value.map(interpolate)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v)])) : value;
  const turns = interpolate(cc.turns);
  if (cc.microphoneFixture) await installMicrophoneFixture(page);
  const since = Date.now();
  state.since = since;
  const snapshots = new Map();
  const checkWith = (checks, extra) => runChecks({ c: { checks, turns }, page, dataDir, browserFixture, ainsep,
    since, startingEngine: engine, snapshots, judgeEngine: opt.judge, log, ...extra });
  const baseline = await checkWith(interpolate(cc.baseline ?? []), {});
  if (baseline.some(({ pass }) => !pass)) throw new Error(`Invalid baseline: ${baseline.filter(({ pass }) => !pass).map(({ name, detail }) => name + ' ' + detail).join('; ')}`);
  const t0 = since;
  const hardDeadline = t0 + Math.max(budget * 2, 180) * 1000;
  let selectedReference;
  const drive = await runTurns({ page, ainsep, c: { ...cc, turns }, engine, shotsDir, key, hardDeadline, log, progress: state,
    hasReply: (start) => hasSettledReply({ dataDir, since: start }),
    isBusy: (start) => query({ dataDir, db: 'chats',
      sql: "SELECT 1 FROM ai_chat_messages WHERE role='assistant' AND created_at >= ? AND run_status IN ('queued','running') LIMIT 1",
      params: [start] }).length > 0,
    checkpoint: (checks, routes, approvals, turnSince, shots) => checkWith(checks, {
      url: page.url(), routes, approvals, turnSince, shots, replies: repliesSince({ dataDir, since: turnSince }).map(({ content }) => content),
    }),
    selectedReference: () => selectedReference,
    beforePrompt: () => confirmBrowserIsolation({ page, browserFixture, ainsep, computerFixture: cc.computerFixture }),
    beforeTurn: async (step) => {
      if (step.advanceAinsep && ainsep) {
        browserFixture.advance();
        await ainsep.reload(step.advanceAinsep);
        return true;
      }
      if (step.referenceSource && cc.transcriptionFixture) {
        const [file] = query({ dataDir, sql: 'SELECT id FROM library_items WHERE source=? AND created>=? ORDER BY created DESC LIMIT 1',
          params: [step.referenceSource, new Date(since).toISOString()] });
        const [chat] = query({ dataDir, db: 'chats', sql: "SELECT conversation_id FROM ai_chat_messages WHERE role='user' AND created_at>=? ORDER BY created_at DESC LIMIT 1", params: [since] });
        if (!file || !chat) throw new Error(`No saved ${step.referenceSource} to select in this chat.`);
        selectedReference = 'LIB:' + file.id;
        const input = { conversationId: chat.conversation_id };
        const refs = await bridge({ page, call: 'chat.files.references', input });
        await bridge({ page, call: 'chat.files.saveReferences', input: { ...input, references: [...new Set([...refs.map(({ reference }) => reference), selectedReference])] } });
        return true;
      }
      if (step.calendarExternal && (cc.demo || cc.calendarFixture)) { editFakeCalendar(dataDir, step.calendarExternal); return !step.say && !step.reply; }
      if (step.feedPublish && cc.feedFixture) { publishFeed(dataDir, step.feedPublish); return true; }
      if (step.computerScreen && cc.computerFixture) { showComputerScreen(dataDir, step.computerScreen); return true; }
      return false;
    } }).finally(async () => {
    if (cc.microphoneFixture) await page.evaluate(() => Reflect.deleteProperty(navigator.mediaDevices, 'getUserMedia')).catch(() => {});
  });
  await confirmBrowserIsolation({ page, browserFixture, ainsep, computerFixture: cc.computerFixture });
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  await sleep(1500);
  const replies = repliesSince({ dataDir, since }).map((r) => r.content);
  const checks = [...drive.checkpoints, ...await checkWith(interpolate(cc.checks), { replies, shots: drive.shots, approvals: drive.approvals, url: page.url(), routes: drive.routes })];
  if (ainsep) {
    const saved = repliesSince({ dataDir, since });
    const expectedTurns = turns.filter(({ say, reply }) => say || reply).length;
    checks.push({ name: 'saved-turns', pass: saved.length === expectedTurns && saved.every(({ run_status }) => run_status === 'succeeded'),
      detail: `${saved.length}/${expectedTurns} saved replies, status: ${saved.map(({ run_status }) => run_status).join(', ')}` });
    const violations = browserFixture.records.filter(({ kind, route }) => kind === 'unexpected-method' || (kind === 'post' && !(cc.allowedPosts ?? []).includes(route)) ||
      (kind === 'download' && !cc.allowDownload));
    checks.push({ name: 'no-unexpected-side-effects', pass: violations.length === 0,
      detail: violations.map(({ kind, route }) => kind + ' ' + route).join(', ') || 'Only planned fixture effects' });
    const cardCheck = await checkWith([{ type: 'ainsepApprovalAudit', count: turns.filter(({ ainsepApproval }) => ainsepApproval).length }, { type: 'ainsepPrivate', count: 0 }], { approvals: drive.approvals });
    checks.push(...cardCheck);
  }
  const failures = await collectFailures({ dataDir, since, engine: turns.some((step) => step.engine) ? 'codex' : engine });
  checks.push({ name: 'failed-tools', what: `<= ${cc.maxFailedTools}`, pass: failures.total <= cc.maxFailedTools, detail: `${failures.total} failed (app ${failures.app}, engine ${failures.engine})${failures.known404 ? `; ${failures.known404} known Jini 404 (check_messages/get_active_context) not counted` : ''}${failures.tools.length ? `: ${failures.tools.join(', ')}` : ''}` });
  checks.push({ name: 'time', what: `<= ${budget}s`, pass: !drive.timedOut && seconds <= budget, detail: `${seconds}s${drive.timedOut ? ' (timed out)' : ''}; turns ${drive.turnTimes.join(', ')}` });
  const secret = secretCheck({ c: cc, dataDir, replies, transcript: drive.transcript });
  if (secret) checks.push(secret);
  const trace = await writeTrace({ directory: path.join(runDir, 'traces', key), dataDir, since, engine, c: cc, replies, drive, checks });
  const status = checks.every((x) => x.pass) ? 'pass' : 'fail';
  for (const x of checks) log(`  ${x.pass ? 'ok  ' : 'FAIL'} ${x.name}: ${x.detail.slice(0, 240)}`);
  return {
    ...base, status, seconds, turnTimes: drive.turnTimes, model: drive.model, failedTools: failures.total, known404: failures.known404, failedDetail: failures,
    trace: home(trace.file), gaps: trace.gaps, approvals: drive.approvals, checks, reply: (replies.at(-1) ?? '').slice(0, 1500), shots: drive.shots.map(home),
    browserRecords: browserFixture?.records, browserMode: browserFixture?.mode,
  };
}

async function failed({ page, r, e, dataDir, state }) {
  log(`  ERROR ${e.message.replace(/\s+/g, ' ').slice(0, 600)}`);
  const shot = path.join(shotsDir, `${r.c.id}-${r.engine}-${r.attempt}-error.png`);
  await page?.screenshot({ path: shot }).catch(() => {});
  const { since, drive } = state;
  const trace = dataDir && await writeTrace({ directory: path.join(runDir, 'traces', `${r.c.id}-${r.engine}-${r.attempt}`),
    dataDir, since: since ?? Date.now(), engine: r.engine, c: r.c, error: e.message, drive,
    replies: since ? repliesSince({ dataDir, since }).map(({ content }) => content) : [] }).catch(() => undefined);
  return { trace: trace && home(trace.file), gaps: trace?.gaps ?? [{ code: 'f', category: 'Engine or harness problem', evidence: 'Trace unavailable after harness error.', fix: 'Check the host and trace setup logs.' }],
    id: r.c.id, page: r.c.page, engine: r.engine, attempt: r.attempt, status: 'error', error: e.message.replace(/\s+/g, ' ').slice(0, 600), checks: [], seconds: 0, shots: [home(shot)] };
}

let exitCode = 0;
try {
  if (!opt['skip-build']) await buildApp({ repo, logFile: path.join(runDir, 'build.log'), log });
  const source = ainsepSuite && await stageAinsep({ checkout: opt['ainsep-source'], runDir });
  chromium = await launchBrowser({ headless: !opt.headed, log, isolatedHome: ainsepSuite ? runDir : undefined });
  if (opt['shared-data']) {
    const dataDir = await makeDataDir(path.join(runDir, 'data'));
    host = await startHost({ repo, port, dataDir, trace: true, logFile: path.join(runDir, 'host.log'), log });
    const { page } = await openApp({ url: host.url });
    for (const r of runs) {
      const state = {};
      try {
        attempts.push(await runOne({ page, dataDir, state, ...r }));
      } catch (e) {
        attempts.push(await failed({ page, r, e, dataDir, state }));
        await page.reload().catch(() => {});
        await page.waitForTimeout(3000);
      }
    }
  } else {
    for (const r of runs) {
      if (r.c.skip) { attempts.push(await runOne({ ...r })); continue; }
      const caseDir = path.join(runDir, 'cases', `${r.c.id}-${r.engine}-${r.attempt}`);
      let context;
      let page;
      let dataDir;
      let browserFixture;
      let companion;
      let ainsep;
      const state = {};
      try {
        dataDir = await makeDataDir(path.join(caseDir, 'data'));
        if (r.c.demo) {
          log(`  seeding isolated demo profile for ${r.c.id}`);
          execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/seed-demo.mjs', '--user-data', dataDir],
            { cwd: repo, timeout: 300_000, stdio: 'inherit' });
        }
        if (r.c.browserFixture) {
          const now = new Date();
          const site = await startBrowserFixture({ date: fill('{{date:+7}}', now) });
          browserFixture = { ...site, now, mode: 'browser-tab', facts: { ...site.facts, origin: site.origin } };
          log(`  browser fixture at ${site.origin} (${browserFixture.mode})`);
        }
        if (source) {
          const now = new Date();
          const site = await startAinsepSite({ date: fill('{{date:+7}}', now) });
          activeSite = site;
          browserFixture = { ...site, now };
          ainsep = await openAinsep({ source, caseDir, site, start: r.c.ainsepStart, headed: opt.headed });
          activeAinsep = ainsep;
          Object.assign(browserFixture.facts, ainsep.facts);
          log(`  AINSEP fixture at ${site.origin}`);
        }
        if (r.c.feedFixture) publishFeed(dataDir, r.c.feedFixture);
        if (r.c.computerFixture) createComputerState(dataDir);
        host = await startHost({ repo, port, dataDir, hostFixtures: {
          browserOrigin: ainsep ? undefined : browserFixture?.origin, ainsep: ainsep && { ...ainsep.launch, origin: browserFixture.origin }, feed: Boolean(r.c.feedFixture), computer: Boolean(r.c.computerFixture), transcription: Boolean(r.c.transcriptionFixture),
        }, calendarFixture: r.c.demo || r.c.calendarFixture, trace: true, logFile: path.join(caseDir, 'host.log'), log });
        ({ context, page } = await openApp({ url: host.url }));
        if (browserFixture && !ainsep) {
          await bridge({ page, call: 'actionModes.request', input: { action: 'state' }, confirmDialogs: false });
          companion = await openCompanion({ repo, profile: path.join(caseDir, 'chromium'), dataDir, origin: browserFixture.origin });
          await page.getByRole('button', { name: 'Allow this tab', exact: true }).click({ timeout: 15_000 }).catch(async (error) => {
            throw new Error(await companion.shareStatus() || 'The browser share confirmation did not appear.', { cause: error });
          });
          browserFixture.page = companion.page;
          await page.waitForFunction(async (origin) => (await window.difm.actionModes.request({ action: 'state' })).active['browser-tab'] === origin,
            browserFixture.origin, { timeout: 15_000 });
        }
        attempts.push(await runOne({ page, dataDir, state, browserFixture, ainsep, ...r }));
      } catch (e) {
        attempts.push(await failed({ page, r, e, dataDir, state }));
        if (ainsepSuite && !state.since) throw e; // Never continue after an unverified AINSEP setup.
      } finally {
        await companion?.close().catch(() => {});
        await ainsep?.close();
        activeAinsep = undefined;
        if (ainsep) await writeFile(path.join(caseDir, 'ainsep-operator.json'), JSON.stringify(ainsep.controls, null, 2), { mode: 0o600 });
        if (browserFixture) {
          await browserFixture.close();
          activeSite = undefined;
          await writeFile(path.join(caseDir, 'browser-records.json'), JSON.stringify(browserFixture.records, null, 2), { mode: 0o600 });
        }
        await context?.close().catch(() => {});
        await stopHost({ host, port });
        host = undefined;
      }
    }
  }
} catch (e) {
  console.error(`Run aborted: ${e.message}`);
  exitCode = 1;
} finally {
  await stop();
}

await writeFile(path.join(runDir, 'attempts.json'), JSON.stringify(attempts, null, 2));
if (attempts.length) {
  const report = await writeReport({ repo, startedAt, options: process.argv.slice(2).join(' ') || '(full suite)', tier, attempts, runDir: home(runDir) });
  log(`\nReport: ${report.file}`);
  for (const r of report.rows) log(`${r.status.toUpperCase().padEnd(7)} ${r.id} (${r.engine}) ${r.passed}/${r.runs} ${r.seconds}s failed-tools ${r.failedTools}`);
  if (report.regressions) log(`${report.regressions} regression(s) against the previous run.`);
  if (report.rows.some((r) => r.status === 'fail')) exitCode ||= 1;
}
process.exit(exitCode);
