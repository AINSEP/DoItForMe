// Boots the packaged desktop app and fails unless its window loads and stays up.
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const listening = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//u;

async function hasWindow(port) {
  if (!port) return false;
  const pages = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2_000) })
    .then((response) => response.json()).catch(() => []);
  return pages.some((page) => page.type === 'page' && new URL(page.url).pathname.endsWith('/renderer/index.html'));
}

function launch({ command, args }) {
  const child = spawn(command, args, { detached: true, stdio: ['ignore', 'inherit', 'pipe'] });
  const app = { child, port: undefined, log: '', ended: undefined };
  app.closed = new Promise((resolve) => {
    child.on('error', (error) => { app.ended = error.message; resolve(); });
    child.on('close', (code, signal) => { app.ended = `exit ${code ?? signal}`; resolve(); });
  });
  child.stderr.on('data', (chunk) => {
    app.log = (app.log + chunk).slice(-20_000);
    app.port ??= listening.exec(app.log)?.[1];
  });
  return app;
}

async function waitForWindow(app, { timeoutMs, settleMs }) {
  const deadline = Date.now() + timeoutMs;
  while (!await hasWindow(app.port)) {
    if (app.ended) throw new Error(`The app stopped before its window loaded (${app.ended}).\n${app.log}`);
    if (Date.now() > deadline) throw new Error(`No app window after ${timeoutMs} ms.\n${app.log}`);
    await delay(100);
  }
  await delay(settleMs);
  if (app.ended) throw new Error(`The app stopped after its window loaded (${app.ended}).\n${app.log}`);
}

// The app's helper processes share its group, so stop the whole group it was started in.
async function stop(app) {
  try {
    if (app.child.pid) process.kill(-app.child.pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  await app.closed;
}

// Installed plugin folders are read-only, so make them writable before deleting.
async function unlockFolders(folder) {
  await chmod(folder, 0o700);
  const entries = await readdir(folder, { withFileTypes: true });
  for (const entry of entries) if (entry.isDirectory()) await unlockFolders(path.join(folder, entry.name));
}

export async function bootPackagedApp({ command, args = [], timeoutMs = 60_000, settleMs = 5_000 }) {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-boot-'));
  const app = launch({ command, args: [...args, '--no-sandbox', '--password-store=basic',
    '--remote-debugging-port=0', `--user-data-dir=${userData}`] });
  try {
    await waitForWindow(app, { timeoutMs, settleMs });
  } finally {
    await stop(app);
    await unlockFolders(userData);
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await bootPackagedApp({ command: path.resolve(process.argv[2]) });
  console.log('The packaged app started and stayed up.');
}
