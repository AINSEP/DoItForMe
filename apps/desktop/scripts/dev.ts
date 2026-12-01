/** Owns the Electron process and its Vite server, unless using a standalone DIFM renderer. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createServer } from 'vite';
import { desktopViteMarker, isStandaloneRenderer, rendererIdentity, reportPortInUse } from './dev-port.ts';

const appRoot = path.resolve(import.meta.dirname, '..');

async function startRenderer({ port, standalone }: { port: number; standalone: boolean }) {
  const server = await createServer({
    configFile: path.join(appRoot, 'vite.config.mts'),
    server: { port },
    plugins: standalone ? [{
      name: 'difm-standalone-desktop-renderer',
      configureServer: (vite) => {
        vite.middlewares.use(desktopViteMarker, (_req, res) => { res.setHeader('X-Difm-Renderer', rendererIdentity({ appRoot })); res.end(); });
      },
    }] : [],
  });
  try { await server.listen(); return server; }
  catch (error) { await server.close(); throw error; }
}

async function electronPath({ close }: { close: () => Promise<void> }) {
  try { return createRequire(import.meta.url)('electron') as string; }
  catch (error) { await close(); throw error; }
}

async function runElectron({ url, close }: { url: string; close: () => Promise<void> }) {
  const binary = await electronPath({ close });
  const electron = spawn(binary, ['.'], { cwd: appRoot, stdio: 'inherit', env: { ...process.env, DIFM_RENDERER_URL: url } });
  const stop = () => { electron.kill(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return new Promise<number>((resolve, reject) => {
    electron.once('error', reject);
    electron.once('exit', (code) => resolve(code ?? 0));
  }).finally(async () => {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    await close();
  });
}

async function main({ port, env }: { port: number; env: NodeJS.ProcessEnv }) {
  const url = `http://127.0.0.1:${port}/`;
  if (env['DIFM_REUSE_RENDERER'] === '1' && await isStandaloneRenderer({ url, appRoot })) {
    console.info(`DIFM reusing the standalone renderer at ${url}`);
    return runElectron({ url, close: () => Promise.resolve() });
  }
  const standalone = env['DIFM_DEV_RENDERER_ONLY'] === '1';
  try {
    const server = await startRenderer({ port, standalone });
    if (!standalone) return await runElectron({ url, close: () => server.close() });
    console.info(`DIFM desktop renderer listening at ${url} (PID ${process.pid})`);
    const stop = () => { void server.close().then(() => process.exit(0)); };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    return 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE' && !/Port \d+ is already in use/u.test(String(error))) throw error;
    reportPortInUse({ port, url });
    return 0;
  }
}

process.exitCode = await main({ port: Number(process.env['DIFM_DEV_PORT'] ?? 5178), env: process.env });
