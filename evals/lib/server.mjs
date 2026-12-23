// Builds the browser-mode app once (`build:web`, what `pnpm run dev` runs first), then starts the
// web host on the eval port with a throwaway data dir, as often as the runner needs a fresh one.
// Stops every process it started by exact PID. Never touches any other port or process.
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export const FORBIDDEN_PORTS = new Set([5176, 5178, 5290]);

export function portBusy(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: 'localhost' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

/** Every descendant PID of `root` (exact PIDs, read from `ps`). */
export function descendants(root) {
  const out = execFileSync('ps', ['-Ao', 'pid=,ppid='], { encoding: 'utf8' });
  const children = new Map();
  for (const line of out.trim().split('\n')) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (!children.has(ppid)) children.set(ppid, []);
    children.get(ppid).push(pid);
  }
  const found = [];
  const walk = (pid) => { for (const c of children.get(pid) ?? []) { found.push(c); walk(c); } };
  walk(root);
  return found;
}

function signal(pid, value) {
  try { return process.kill(pid, value); }
  catch (error) {
    // A descendant may already be gone by the time we signal it.
    if (error.code !== 'ESRCH') throw error;
    return false;
  }
}
const alive = (pid) => signal(pid, 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function stopTree({ pid, log = () => {} }) {
  if (!pid || !alive(pid)) return;
  const tree = [pid, ...descendants(pid)];
  log(`stopping PIDs ${tree.join(' ')}`);
  signal(pid, 'SIGTERM');
  for (let i = 0; i < 30 && tree.some(alive); i++) await sleep(500);
  for (const p of tree.filter(alive)) signal(p, 'SIGTERM');
  for (let i = 0; i < 10 && tree.some(alive); i++) await sleep(500);
  for (const p of tree.filter(alive)) signal(p, 'SIGKILL');
}

function observeStartup(child) {
  const startup = {};
  child.once('error', (error) => { startup.failure = error; });
  child.once('exit', (exitCode, signalCode) => { startup.exit = { exitCode, signalCode }; });
  return startup;
}

export async function waitFor({ child, test, timeoutMs, logFile, what, log, pause = sleep }) {
  const startup = observeStartup(child);
  let text = '';
  child.stdout.on('data', (d) => { text += d; });
  child.stderr.on('data', (d) => { text += d; });
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (startup.failure) throw new Error(`${what} could not start. See ${logFile}.`, { cause: startup.failure });
    const end = startup.exit ?? child;
    if (end.exitCode != null || end.signalCode != null) {
      if (!test && end.exitCode === 0 && !end.signalCode) return;
      throw new Error(`${what} exited early (${end.signalCode ?? end.exitCode}). See ${logFile}.`);
    }
    if (test?.({ text })) return;
    await pause(500);
  }
  await stopTree({ pid: child.pid, log });
  throw new Error(`${what} did not finish within ${timeoutMs / 1000}s. See ${logFile}.`);
}

function launch({ command, args, cwd, env, logFile, ipc = false }) {
  const out = createWriteStream(logFile);
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe', ...(ipc ? ['ipc'] : [])] });
  child.stdout.pipe(out);
  child.stderr.pipe(out);
  return child;
}

/** The desktop workspace's browser-mode build, also used by `pnpm run dev`. */
export async function buildApp({ repo, logFile, timeoutMs = 900_000, log = () => {} }) {
  const child = launch({ command: 'pnpm', args: ['--filter', 'difm-desktop', 'run', 'build:web'], cwd: repo, env: process.env, logFile });
  log(`building the app (PID ${child.pid}), log ${logFile}`);
  await waitFor({ child, timeoutMs, logFile, what: 'The build', log });
}

async function requireEvalPort(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || FORBIDDEN_PORTS.has(port)) throw new Error(`Choose an unreserved port (received ${port}).`);
  if (await portBusy(port)) throw new Error(`Port ${port} is already in use. Stop whatever runs there first; the evals never kill unknown processes.`);
}

function hostLaunch({ repo, port, dataDir, hostFixtures, clock, chromiumPath, batchReset, trace }) {
  const env = { ...process.env, DIFM_USER_DATA_DIR: dataDir, DIFM_DEV_PORT: String(port), DIFM_DEV_OPEN: '0', DIFM_REUSE_RENDERER: '0' };
  if (trace) env.DIFM_EVAL_FIXTURES = JSON.stringify(hostFixtures);
  env.DIFM_EVAL_BATCH_RESET = batchReset ? '1' : '0';
  if (chromiumPath) env.DIFM_CHROMIUM_PATH = chromiumPath;
  delete env.DIFM_EVAL_AINSEP_COMPANION;
  delete env.DIFM_EVAL_CLOCK;
  const preload = [];
  if (clock) {
    if (!trace) throw new Error('Demo civil time requires the isolated local eval host.');
    env.TZ = clock.timeZone;
    env.DIFM_EVAL_CLOCK = JSON.stringify(clock);
    preload.push('--import', path.join(repo, 'evals/fixtures/demo-clock-preload.mjs'));
  }
  if (trace && hostFixtures.ainsep) env.DIFM_EVAL_AINSEP_COMPANION = path.join(hostFixtures.ainsep.root, 'companion.json');
  const entry = trace ? path.join(repo, 'evals/fixtures/eval-host.mjs') : 'dist/web/web-host/index.js';
  return { env, args: [...preload, '--disable-warning=ExperimentalWarning', entry], cwd: path.join(repo, 'apps', 'desktop') };
}

function hostReady(text, { port, trace, clock }) {
  if (!text.includes(`listening at http://localhost:${port}`)) return false;
  if (trace && !text.includes('[difm] Eval browser isolation active')) {
    throw new Error('Eval host did not confirm browser isolation. Build the current app before running evals.');
  }
  if (clock && !text.includes('[difm] Eval civil clock active')) throw new Error('Eval host did not install its civil clock.');
  return true;
}

/** Starts the built web host (dist/web/web-host) with `dataDir` on `port`; returns its PID and URL. */
/* Batch sessions use a disposable profile and also get health and IPC controls. */
export async function startHost({ repo, port, dataDir, logFile, hostFixtures = {}, clock, chromiumPath, batchReset = false, trace = false, timeoutMs = 300_000, log = () => {} }) {
  await requireEvalPort(port);
  const settings = hostLaunch({ repo, port, dataDir, hostFixtures, clock, chromiumPath, batchReset, trace });
  const child = launch({ command: process.execPath, ...settings, logFile, ipc: batchReset });
  log(`  app host PID ${child.pid}, data ${dataDir}`);
  try {
    await waitFor({ child, timeoutMs, logFile, what: 'The app host', log, test: ({ text }) => hostReady(text, { port, trace, clock }) });
  } catch (error) {
    await stopTree({ pid: child.pid, log });
    throw error;
  }
  return { pid: child.pid, url: `http://localhost:${port}`, alive: () => child.exitCode === null && child.signalCode === null,
    command: (name) => hostCommand(child, name) };
}

function hostCommand(child, name) {
  return new Promise((resolve, reject) => {
    const finish = (error, result) => {
      clearTimeout(timer);
      child.off('message', reply);
      child.off('exit', dead);
      if (error) reject(error);
      else resolve(result);
    };
    const reply = ({ command, result, error }) => {
      if (command === name) finish(error && new Error(error), result);
    };
    const dead = () => finish(new Error('The eval host exited during ' + name));
    const timer = setTimeout(() => finish(new Error('The eval host timed out during ' + name)), 15_000);
    child.once('exit', dead);
    child.on('message', reply);
    child.send(name, (error) => { if (error) finish(error); });
  });
}

/** Stops a host and waits until its port is free again, so the next case can start on it. */
export async function stopHost({ host, port, log = () => {} }) {
  await stopTree({ pid: host?.pid, log });
  for (let i = 0; i < 40 && await portBusy(port); i++) await sleep(250);
}
