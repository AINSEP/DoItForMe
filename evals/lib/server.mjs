// Starts `npm run dev` (browser mode) on the eval port with a throwaway data dir, and stops
// every process it started by exact PID. Never touches any other port or process.
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import net from 'node:net';

export const FORBIDDEN_PORT = 5176;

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

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function stopTree({ pid, log = () => {} }) {
  if (!pid || !alive(pid)) return;
  const tree = [pid, ...descendants(pid)];
  log(`stopping PIDs ${tree.join(' ')}`);
  try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
  for (let i = 0; i < 30 && tree.some(alive); i++) await sleep(500);
  for (const p of tree.filter(alive)) { try { process.kill(p, 'SIGTERM'); } catch { /* gone */ } }
  for (let i = 0; i < 10 && tree.some(alive); i++) await sleep(500);
  for (const p of tree.filter(alive)) { try { process.kill(p, 'SIGKILL'); } catch { /* gone */ } }
}

export async function startServer({ repo, port, dataDir, logFile, timeoutMs = 600_000, log = () => {} }) {
  if (port === FORBIDDEN_PORT) throw new Error(`Port ${FORBIDDEN_PORT} belongs to the owner. Pick another port.`);
  if (await portBusy(port)) throw new Error(`Port ${port} is already in use. Stop whatever runs there first; the evals never kill unknown processes.`);
  const out = createWriteStream(logFile);
  const env = { ...process.env, DIFM_USER_DATA_DIR: dataDir, DIFM_DEV_PORT: String(port), DIFM_DEV_OPEN: '0' };
  const child = spawn('npm', ['run', 'dev'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(out);
  child.stderr.pipe(out);
  let text = '';
  child.stdout.on('data', (d) => { text += d; });
  child.stderr.on('data', (d) => { text += d; });
  log(`dev server PID ${child.pid}, log ${logFile}`);
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (text.includes(`listening at http://localhost:${port}`)) return { pid: child.pid, url: `http://localhost:${port}` };
    if (child.exitCode !== null) throw new Error(`Dev server exited early (code ${child.exitCode}). See ${logFile}.`);
    await sleep(1000);
  }
  await stopTree({ pid: child.pid, log });
  throw new Error(`Dev server did not start within ${timeoutMs / 1000}s. See ${logFile}.`);
}
