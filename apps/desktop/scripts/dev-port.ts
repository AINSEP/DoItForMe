import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { createServer } from 'node:net';
import { browserDevAddress } from '../src/contracts/browser-dev-port.ts';

export type DevMode = 'web' | 'desktop';
export const desktopViteMarker = '/__difm_desktop_renderer';

export function devAddress({ mode, env }: { mode: DevMode; env: NodeJS.ProcessEnv }) {
  if (mode === 'web') return browserDevAddress(env['DIFM_DEV_PORT']);
  const port = Number(env['DIFM_DESKTOP_DEV_PORT'] ?? 5178);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a DIFM development port from 1 to 65535.');
  return { port, url: `http://127.0.0.1:${port}/` };
}

export async function portInUse({ port, url }: { port: number; url: string }) {
  return await probe({ port, host: '127.0.0.1' }) || (new URL(url).hostname === 'localhost' && await probe({ port, host: '::1' }));
}

function probe({ port, host }: { port: number; host: string }) {
  return new Promise<boolean>((resolve, reject) => {
    const check = createServer();
    check.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(true);
      else if (host === '::1' && ['EADDRNOTAVAIL', 'EAFNOSUPPORT'].includes(error.code ?? '')) resolve(false);
      else reject(error);
    });
    check.listen({ port, host }, () => check.close(() => resolve(false)));
  });
}

export function reportPortInUse({ port, url }: { port: number; url: string }) {
  const { pid } = portOwner({ port });
  console.info(`DIFM already running at ${url}${pid ? ` (PID ${pid})` : ''}`);
}

function portOwner({ port }: { port: number }, { run = spawnSync, platform = process.platform } = {}) {
  if (platform !== 'win32') {
    const { stdout } = run('lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    const pid = stdout?.match(/^\d+$/mu)?.[0];
    return { pid };
  }
  const { stdout } = run('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
  const pid = stdout?.match(new RegExp(`^\\s*TCP\\s+\\S+:${port}\\s+\\S+:0\\s+\\S+\\s+(\\d+)\\s*$`, 'mi'))?.[1];
  return { pid };
}

export function rendererIdentity({ appRoot }: { appRoot: string }) {
  return createHash('sha256').update(realpathSync(appRoot)).digest('hex');
}

export async function isStandaloneRenderer({ url, appRoot }: { url: string; appRoot: string }, { request = fetch } = {}) {
  try {
    const res = await request(new URL(desktopViteMarker, url), { signal: AbortSignal.timeout(1000), redirect: 'error' });
    return res.ok && res.headers.get('X-Difm-Renderer') === rendererIdentity({ appRoot });
  } catch { return false; }
}
