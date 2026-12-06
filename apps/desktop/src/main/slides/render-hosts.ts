import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import type { CdpPage, OpenPage } from './render.ts';

/** In the Electron app: a hidden, offscreen window in its own in-memory session, driven by the debugger. */
export function electronPages(): OpenPage {
  return async () => {
    const { BrowserWindow } = await import('electron');
    const window = new BrowserWindow({ show: false, width: 960, height: 540, webPreferences: {
      offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'difm-slide-render', spellcheck: false,
    } });
    const { debugger: cdp } = window.webContents;
    cdp.attach('1.3');
    return {
      send: (method, params) => cdp.sendCommand(method, params) as Promise<Record<string, unknown>>,
      close: async () => { if (!window.isDestroyed()) window.destroy(); },
    };
  };
}

/** Playwright's bundled headless Chromium (or DIFM_CHROMIUM_PATH) serves browser mode; never the owner's Chrome. */
export function findChromium(env: NodeJS.ProcessEnv = process.env) {
  if (env['DIFM_CHROMIUM_PATH'] && existsSync(env['DIFM_CHROMIUM_PATH'])) return env['DIFM_CHROMIUM_PATH'];
  const roots = [env['PLAYWRIGHT_BROWSERS_PATH'], path.join(homedir(), 'Library/Caches/ms-playwright'), path.join(homedir(), '.cache/ms-playwright')];
  for (const root of roots) {
    if (!root || !existsSync(root)) continue;
    for (const folder of readdirSync(root).filter((name) => name.startsWith('chromium_headless_shell-')).sort().reverse()) {
      for (const build of readdirSync(path.join(root, folder))) {
        const binary = path.join(root, folder, build, 'chrome-headless-shell');
        if (existsSync(binary)) return binary;
      }
    }
  }
  throw new Error('Slide rendering in browser mode needs Playwright\'s Chromium (npx playwright install chromium-headless-shell) or DIFM_CHROMIUM_PATH.');
}

function devtoolsUrl(child: ChildProcess) {
  return new Promise<string>((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Chromium did not start.')), 20_000);
    child.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      const match = /DevTools listening on (ws:\/\/\S+)/u.exec(output);
      if (match) { clearTimeout(timer); resolve(match[1]!); }
    });
    child.once('exit', () => { clearTimeout(timer); reject(new Error('Chromium exited before it was ready.')); });
  });
}

function connect(url: string) {
  const socket = new WebSocket(url);
  const pending = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>();
  let next = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as { id?: number; result?: Record<string, unknown>; error?: { message: string } };
    const waiter = message.id === undefined ? undefined : pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id!);
    if (message.error) waiter.reject(new Error(message.error.message)); else waiter.resolve(message.result ?? {});
  });
  socket.addEventListener('close', () => {
    for (const waiter of pending.values()) waiter.reject(new Error('Chromium closed.'));
    pending.clear();
  });
  const opened = new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not reach Chromium.')), { once: true });
  });
  const send = async (method: string, params: Record<string, unknown> = {}, sessionId?: string) => {
    await opened;
    next += 1;
    const id = next;
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Chromium did not answer ${method}.`)); }, 60_000);
      pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  };
  return { send, close: () => socket.close() };
}

type Browser = { send: ReturnType<typeof connect>['send']; stop: () => void };

async function launchBrowser(): Promise<Browser> {
  const profile = await mkdtemp(path.join(tmpdir(), 'difm-slide-chromium-'));
  const child = spawn(findChromium(), ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--allow-file-access-from-files', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const stopChild = () => { if (child.exitCode === null) child.kill('SIGKILL'); };
  process.once('exit', stopChild);
  try {
    const socket = connect(await devtoolsUrl(child));
    return { send: socket.send, stop: () => {
      socket.close();
      stopChild();
      process.removeListener('exit', stopChild);
      void rm(profile, { recursive: true, force: true }).catch(() => {});
    } };
  } catch (error) { stopChild(); throw error; }
}

/** One headless Chromium serves every render and closes after a minute without work. */
export function chromiumPages(): OpenPage {
  let browser: Promise<Browser> | undefined;
  let open = 0;
  let idle: NodeJS.Timeout | undefined;
  return async () => {
    clearTimeout(idle);
    open += 1;
    try {
      browser ??= launchBrowser();
      const session = await browser;
      const { targetId } = await session.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await session.send('Target.attachToTarget', { targetId, flatten: true });
      const page: CdpPage = {
        send: (method, params) => session.send(method, params, String(sessionId)),
        close: async () => {
          await session.send('Target.closeTarget', { targetId }).catch(() => {});
          open -= 1;
          if (!open) idle = setTimeout(() => { const current = browser; browser = undefined; void current?.then(({ stop }) => stop()); }, 60_000).unref();
        },
      };
      return page;
    } catch (error) {
      open -= 1;
      browser = undefined;
      throw error;
    }
  };
}

export function hostPages(): OpenPage {
  return process.versions['electron'] ? electronPages() : chromiumPages();
}
