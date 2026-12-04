#!/usr/bin/env node
// DIFM AI evals: real prompts to the in-app assistant, graded on outcomes.
// Usage: npm run evals -- [--page todos] [--engine claude|codex] [--quick | --stress | --holdout] [--repeat 3] [--case id,id]
//                         [--port 5231] [--data-root DIR] [--judge claude|codex] [--headed] [--shared-data] [--list]
// Browser cases accept --browser-provider isolated|shared. --browser-runtime DIR can reuse an installed disposable isolated runtime.
// Every case gets a fresh data dir and a fresh app host by default; --shared-data keeps one data dir
// for the whole run and resets it through the bridge between cases (faster, but leaks docs, Library
// files, action items and plugin states from case to case).
// Runs ONLY when the owner or the coordinator asks. Never in CI, in Codex Cloud, or automatically.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { launchBrowser } from './lib/browser.mjs';
import { openCompanion } from './lib/companion.mjs';
import { runChecks, secretCheck } from './lib/checks.mjs';
import { query, repliesSince } from './lib/db.mjs';
import { bridge, confirmAppDialog, goto, runTurns } from './lib/drive.mjs';
import { writeReport } from './lib/report.mjs';
import { demoRoutes, fill, loadScenarios, selectRuns } from './lib/scenarios.mjs';
import { buildFile } from './lib/fixture-files.mjs';
import { editFakeCalendar } from './fixtures/fake-calendar.mjs';
import { startBrowserFixture } from './fixtures/browser-site.mjs';
import { buildApp, FORBIDDEN_PORTS, startHost, stopHost, stopTree } from './lib/server.mjs';
import { writeTrace } from './lib/trace.mjs';
import { collectFailures } from './lib/tool-failures.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const { values: opt } = parseArgs({
  options: {
    page: { type: 'string' }, engine: { type: 'string' }, quick: { type: 'boolean', default: false }, stress: { type: 'boolean', default: false },
    'shared-data': { type: 'boolean', default: false }, 'skip-build': { type: 'boolean', default: false },
    repeat: { type: 'string', default: '1' }, case: { type: 'string' }, port: { type: 'string', default: '5231' },
    'data-root': { type: 'string' }, judge: { type: 'string', default: 'claude' }, headed: { type: 'boolean', default: false },
    'browser-runtime': { type: 'string' }, 'browser-provider': { type: 'string', default: 'isolated' },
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
const port = Number(opt.port);
if (FORBIDDEN_PORTS.has(port)) { console.error(`Port ${port} is the owner's. Use another port.`); process.exit(2); }
if (opt.engine && !['claude', 'codex'].includes(opt.engine)) { console.error('--engine must be claude or codex.'); process.exit(2); }
if (!['isolated', 'shared'].includes(opt['browser-provider'])) throw new Error('--browser-provider must be isolated or shared.');
if ([opt.quick, opt.stress, opt.holdout].filter(Boolean).length > 1) { console.error('Choose one of --quick, --stress or --holdout.'); process.exit(2); }
// --case runs are spot checks: tier "case", so they never become the baseline for a quick, stress or core diff.
const tier = opt.case ? 'case' : opt.holdout ? 'holdout' : opt.stress ? 'stress' : opt.quick ? 'quick' : 'core';
const fixturesDir = path.join(repo, 'evals', 'fixtures');
const seeds = JSON.parse(await readFile(path.join(fixturesDir, 'seeds.json'), 'utf8'));

const cases = await loadScenarios({ dir: path.join(repo, 'evals', 'scenarios') });
if (opt.coverage) {
  const { writeCoverage } = await import('./lib/coverage.mjs');
  process.exit(await writeCoverage({ repo, cases }) ? 0 : 1);
}
const allTiers = opt.list && !opt.quick && !opt.stress && !opt.holdout;
const runs = selectRuns({ cases, allTiers, holdout: opt.holdout, page: opt.page, engine: opt.engine, quick: opt.quick, stress: opt.stress, only: opt.case?.split(','), repeat: Math.max(1, Number(opt.repeat) || 1) });
if (opt.list || !runs.length) {
  for (const r of runs) log(`${r.c.id.padEnd(34)} ${r.engine.padEnd(7)} ${r.c.tier.padEnd(7)} ${r.c.page.padEnd(14)} ${r.c.skip ? `SKIP: ${r.c.skip}` : r.c.holdout ? 'HOLDOUT' : ''}`);
  log(`${cases.length} cases in total; ${runs.length} runs selected.`);
  process.exit(runs.length ? 0 : 1);
}

if (opt['shared-data'] && runs.some(({ c }) => c.demo || c.calendarFixture || c.browserFixture)) {
  throw new Error('Demo, Calendar and browser cases require per-case data directories.');
}
const browserRuntime = opt['browser-runtime'] && realpathSync(opt['browser-runtime']);
const sharedBrowser = opt['browser-provider'] === 'shared';
if (sharedBrowser && (browserRuntime || runs.some(({ c }) => !c.browserFixture))) {
  throw new Error('The shared provider is only for browser fixture cases and uses no isolated runtime.');
}

const startedAt = new Date().toISOString();
const stamp = startedAt.replace(/[:.]/g, '-').slice(0, 19);
const dataRoot = opt['data-root'] ?? process.env.DIFM_EVALS_DATA ?? path.join(os.tmpdir(), 'difm-evals');
const runDir = path.join(dataRoot, `run-${stamp}`);
const shotsDir = path.join(runDir, 'shots');
await mkdir(shotsDir, { recursive: true });
log(`${runs.length} runs (${tier} tier, ${opt['shared-data'] ? 'one shared data dir' : 'fresh data dir per case'}). Artifacts in ${runDir}`);

// The app resolves its data dir with realpath; the Codex session filter compares against it.
async function makeDataDir(dir) { await mkdir(dir, { recursive: true }); return realpathSync(dir); }

let host;
let chromium;
const attempts = [];
const stop = async () => {
  await chromium?.browser.close().catch(() => {});
  await chromium?.server.close().catch(() => {});
  await stopTree({ pid: chromium?.pid, log });
  await stopHost({ host, port, log });
};
process.once('SIGINT', () => { void stop().then(() => process.exit(130)); });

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
  const context = await chromium.browser.newContext({ viewport: { width: 1440, height: 900 } });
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

async function runOne({ page, dataDir, c, engine, attempt, state = {}, browserFixture }) {
  const key = `${c.id}-${engine}-${attempt}`;
  const base = { id: c.id, page: c.page, engine, attempt };
  if (c.skip) return { ...base, status: 'skipped', skip: c.skip, checks: [], seconds: 0 };
  if (c.seed && !seeds[c.seed]) throw new Error(`Unknown seed "${c.seed}" (see evals/fixtures/seeds.json).`);
  const cc = fill({ ...c, fixture: [...(c.seed ? seeds[c.seed] : []), ...(c.fixture ?? [])] }, browserFixture?.now, browserFixture?.facts);
  const budget = cc.budget[engine];
  log(`\n[${key}] ${cc.title ?? ''}`);
  await settle({ page });
  if (opt['shared-data'] && cc.reset !== false) await resetState({ page });
  const vars = {};
  let route = cc.route ?? 'chat';
  if (cc.openDemo) {
    const { type, name } = cc.openDemo;
    const manifest = JSON.parse(await readFile(path.join(dataDir, 'lantern-kelp-demo.json'), 'utf8'));
    vars.demoItem = manifest[type]?.[name];
    if (!vars.demoItem) throw new Error(`Demo ${type} item not found: ${name}`);
    if (cc.surface === 'dock') route = demoRoutes[type](vars.demoItem);
  }
  await goto({ page, route });
  // Fixture steps call the app bridge; `as` names a result so later inputs can say "$name.id".
  const resolve = (v) => typeof v === 'string' && v.startsWith('$') ? v.slice(1).split('.').reduce((o, k) => o?.[k], vars)
    : Array.isArray(v) ? v.map(resolve) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)])) : v;
  if (cc.calendarWrites) {
    if (!cc.demo && !cc.calendarFixture) throw new Error('Calendar write fixtures require the fake Calendar provider.');
    // The job-application task type intentionally makes external tools read-only.
    // Turn it off in Calendar write scenarios against the isolated fake provider.
    await bridge({ page, call: 'plugins.toggle', input: { id: 'apply-to-jobs', enabled: false } });
  }
  if (browserFixture) {
    const mode = browserFixture.mode;
    const call = (input) => bridge({ page, call: 'actionModes.request', input });
    await call({ action: 'toggle', mode, enabled: true });
    await call({ action: 'browser', mode });
    if (mode === 'isolated-browser') {
      await call({ action: 'permission', mode, target: browserFixture.origin, allowed: true });
      if (!(await call({ action: 'runtime', id: 'browser-tab' })).installed) await call({ action: 'install', id: 'browser-tab' });
      if (!(await call({ action: 'runtime', id: 'browser-tab' })).installed) throw new Error('The isolated browser runtime is not installed.');
    }
  }
  for (const f of cc.fixture) {
    const result = f.drop ? await dropFiles({ page, step: f }) : await bridge({ page, call: f.call, input: resolve(f.input) });
    if (f.as) vars[f.as] = result;
  }
  if (cc.fixture.length) await goto({ page, route });
  const turns = cc.turns.map((step) => step.say ? { ...step, say: step.say.replace(/\{\{fixture\.([\w.]+)\}\}/g, (_, field) => String(resolve('$' + field))) } : step);
  if (cc.microphoneFixture) await installMicrophoneFixture(page);
  const since = Date.now();
  state.since = since;
  const t0 = since;
  const hardDeadline = t0 + Math.max(budget * 2, 180) * 1000;
  const drive = await runTurns({ page, c: { ...cc, turns }, engine, shotsDir, key, hardDeadline, log, progress: state,
    isBusy: (start) => query({ dataDir, db: 'chats', sql: "SELECT 1 FROM ai_chat_messages WHERE role='assistant' AND created_at >= ? AND run_status IN ('queued','running') LIMIT 1", params: [start] }).length > 0, checkpoint: (checks, routes, approvals) => runChecks({ c: { checks }, page, dataDir, browserFixture, since, url: page.url(), routes, approvals, log }), beforeTurn: cc.calendarFixture ? (step) => { if (step.calendarExternal) editFakeCalendar(dataDir, step.calendarExternal); } : undefined }).finally(async () => {
    if (cc.microphoneFixture) await page.evaluate(() => Reflect.deleteProperty(navigator.mediaDevices, 'getUserMedia')).catch(() => {});
  });
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  await sleep(1500);
  const replies = repliesSince({ dataDir, since }).map((r) => r.content);
  const checks = [...drive.checkpoints, ...await runChecks({ c: cc, page, dataDir, browserFixture, since, replies, shots: drive.shots, approvals: drive.approvals, url: page.url(), judgeEngine: opt.judge, log, routes: drive.routes })];
  const failures = await collectFailures({ dataDir, since, engine });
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
  chromium = await launchBrowser({ headless: !opt.headed, log });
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
          browserFixture = { ...site, now, mode: sharedBrowser ? 'browser-tab' : 'isolated-browser', facts: { ...site.facts, origin: site.origin } };
          log(`  browser fixture at ${site.origin}`);
          if (browserRuntime) {
            const parent = path.join(dataDir, 'plugin-runtimes');
            await mkdir(parent, { recursive: true });
            await symlink(browserRuntime, path.join(parent, 'browser-tab'), 'junction');
          }
        }
        host = await startHost({ repo, port, dataDir, calendarFixture: r.c.demo || r.c.calendarFixture, trace: true, logFile: path.join(caseDir, 'host.log'), log });
        ({ context, page } = await openApp({ url: host.url }));
        if (sharedBrowser) {
          await bridge({ page, call: 'actionModes.request', input: { action: 'state' }, confirmDialogs: false });
          companion = await openCompanion({ repo, profile: path.join(caseDir, 'chromium'), dataDir, origin: browserFixture.origin });
          await page.getByRole('button', { name: 'Allow this tab', exact: true }).click({ timeout: 15_000 });
          await page.waitForFunction(async (origin) => (await window.difm.actionModes.request({ action: 'state' })).active['browser-tab'] === origin,
            browserFixture.origin, { timeout: 15_000 });
        }
        attempts.push(await runOne({ page, dataDir, state, browserFixture, ...r }));
      } catch (e) {
        attempts.push(await failed({ page, r, e, dataDir, state }));
      } finally {
        await companion?.close().catch(() => {});
        if (browserFixture) {
          await browserFixture.close();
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
