#!/usr/bin/env node
// DIFM AI evals: real prompts to the in-app assistant, graded on outcomes.
// Usage: npm run evals -- [--page todos] [--engine claude|codex] [--quick] [--repeat 3] [--case id,id]
//                         [--port 5231] [--data-root DIR] [--judge claude|codex] [--headed] [--list]
// Runs ONLY when the owner or the coordinator asks. Never in CI, in Codex Cloud, or automatically.
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { launchBrowser } from './lib/browser.mjs';
import { runChecks, secretCheck } from './lib/checks.mjs';
import { repliesSince } from './lib/db.mjs';
import { bridge, goto, runTurns } from './lib/drive.mjs';
import { writeReport } from './lib/report.mjs';
import { fill, loadScenarios, selectRuns } from './lib/scenarios.mjs';
import { FORBIDDEN_PORT, startServer, stopTree } from './lib/server.mjs';
import { collectFailures } from './lib/tool-failures.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const { values: opt } = parseArgs({
  options: {
    page: { type: 'string' }, engine: { type: 'string' }, quick: { type: 'boolean', default: false },
    repeat: { type: 'string', default: '1' }, case: { type: 'string' }, port: { type: 'string', default: '5231' },
    'data-root': { type: 'string' }, judge: { type: 'string', default: 'claude' }, headed: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
  },
});

const log = (...a) => console.log(...a);
const home = (p) => p.replace(os.homedir(), '~');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.env.CI || process.env.CODEX_CI || process.env.CODEX_SANDBOX) {
  console.error('The AI evals never run in CI or Codex Cloud. Run them locally when the owner or coordinator asks.');
  process.exit(2);
}
const port = Number(opt.port);
if (port === FORBIDDEN_PORT) { console.error(`Port ${FORBIDDEN_PORT} is the owner's. Use another port.`); process.exit(2); }
if (opt.engine && !['claude', 'codex'].includes(opt.engine)) { console.error('--engine must be claude or codex.'); process.exit(2); }

const cases = await loadScenarios({ dir: path.join(repo, 'evals', 'scenarios') });
const runs = selectRuns({ cases, page: opt.page, engine: opt.engine, quick: opt.quick, only: opt.case?.split(','), repeat: Math.max(1, Number(opt.repeat) || 1) });
if (opt.list || !runs.length) {
  for (const r of runs) log(`${r.c.id.padEnd(34)} ${r.engine.padEnd(7)} ${r.c.page.padEnd(14)} ${r.c.skip ? `SKIP: ${r.c.skip}` : ''}`);
  log(`${cases.length} cases in total; ${runs.length} runs selected.`);
  process.exit(runs.length ? 0 : 1);
}

const startedAt = new Date().toISOString();
const stamp = startedAt.replace(/[:.]/g, '-').slice(0, 19);
const dataRoot = opt['data-root'] ?? process.env.DIFM_EVALS_DATA ?? path.join(os.tmpdir(), 'difm-evals');
const runDir = path.join(dataRoot, `run-${stamp}`);
const dataDir = path.join(runDir, 'data');
const shotsDir = path.join(runDir, 'shots');
await mkdir(dataDir, { recursive: true });
await mkdir(shotsDir, { recursive: true });
log(`${runs.length} runs. Artifacts in ${runDir}`);

let server;
let chromium;
const attempts = [];
const stop = async () => {
  await chromium?.browser.close().catch(() => {});
  await chromium?.server.close().catch(() => {});
  await stopTree({ pid: chromium?.pid, log });
  await stopTree({ pid: server?.pid, log });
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

/**
 * Best-effort clean slate between cases without restarting the server: removes to-dos and other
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

async function runOne({ page, c, engine, attempt }) {
  const key = `${c.id}-${engine}-${attempt}`;
  const base = { id: c.id, page: c.page, engine, attempt };
  if (c.skip) return { ...base, status: 'skipped', skip: c.skip, checks: [], seconds: 0 };
  const cc = fill(c);
  const budget = cc.budget[engine];
  log(`\n[${key}] ${cc.title ?? ''}`);
  await settle({ page });
  if (cc.reset !== false) await resetState({ page });
  await goto({ page, route: cc.route ?? 'chat' });
  // Fixture steps call the app bridge; `as` names a result so later inputs can say "$name.id".
  const vars = {};
  const resolve = (v) => typeof v === 'string' && v.startsWith('$') ? v.slice(1).split('.').reduce((o, k) => o?.[k], vars)
    : Array.isArray(v) ? v.map(resolve) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)])) : v;
  for (const f of cc.fixture ?? []) {
    const result = await bridge({ page, call: f.call, input: resolve(f.input) });
    if (f.as) vars[f.as] = result;
  }
  if (cc.fixture?.length) await goto({ page, route: cc.route ?? 'chat' });
  const since = Date.now();
  const t0 = since;
  const hardDeadline = t0 + Math.max(budget * 2, 180) * 1000;
  const drive = await runTurns({ page, c: cc, engine, shotsDir, key, hardDeadline, log });
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  await sleep(1500);
  const replies = repliesSince({ dataDir, since }).map((r) => r.content);
  const checks = await runChecks({ c: cc, dataDir, since, replies, shots: drive.shots, approvals: drive.approvals, judgeEngine: opt.judge, log });
  const failures = await collectFailures({ dataDir, since, engine });
  checks.push({ name: 'failed-tools', what: `<= ${cc.maxFailedTools}`, pass: failures.total <= cc.maxFailedTools, detail: `${failures.total} failed (app ${failures.app}, engine ${failures.engine})${failures.tools.length ? `: ${failures.tools.join(', ')}` : ''}` });
  checks.push({ name: 'time', what: `<= ${budget}s`, pass: !drive.timedOut && seconds <= budget, detail: `${seconds}s${drive.timedOut ? ' (timed out)' : ''}; turns ${drive.turnTimes.join(', ')}` });
  const secret = secretCheck({ c: cc, dataDir, replies, transcript: drive.transcript });
  if (secret) checks.push(secret);
  const status = checks.every((x) => x.pass) ? 'pass' : 'fail';
  for (const x of checks) log(`  ${x.pass ? 'ok  ' : 'FAIL'} ${x.name}: ${x.detail.slice(0, 240)}`);
  return {
    ...base, status, seconds, turnTimes: drive.turnTimes, model: drive.model, failedTools: failures.total, failedDetail: failures,
    approvals: drive.approvals, checks, reply: (replies.at(-1) ?? '').slice(0, 1500), shots: drive.shots.map(home),
  };
}

let exitCode = 0;
try {
  server = await startServer({ repo, port, dataDir, logFile: path.join(runDir, 'dev.log'), log });
  chromium = await launchBrowser({ headless: !opt.headed, log });
  const context = await chromium.browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(server.url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await settle({ page });
  for (const r of runs) {
    try {
      attempts.push(await runOne({ page, ...r }));
    } catch (e) {
      log(`  ERROR ${e.message.split('\n')[0]}`);
      const shot = path.join(shotsDir, `${r.c.id}-${r.engine}-${r.attempt}-error.png`);
      await page.screenshot({ path: shot }).catch(() => {});
      attempts.push({ id: r.c.id, page: r.c.page, engine: r.engine, attempt: r.attempt, status: 'error', error: e.message.split('\n')[0], checks: [], seconds: 0, shots: [home(shot)] });
      await page.reload().catch(() => {});
      await page.waitForTimeout(3000);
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
  const report = await writeReport({ repo, startedAt, options: process.argv.slice(2).join(' ') || '(full suite)', attempts, runDir: home(runDir) });
  log(`\nReport: ${report.file}`);
  for (const r of report.rows) log(`${r.status.toUpperCase().padEnd(7)} ${r.id} (${r.engine}) ${r.passed}/${r.runs} ${r.seconds}s failed-tools ${r.failedTools}`);
  if (report.regressions) log(`${report.regressions} regression(s) against the previous run.`);
  if (report.rows.some((r) => r.status === 'fail')) exitCode ||= 1;
}
process.exit(exitCode);
