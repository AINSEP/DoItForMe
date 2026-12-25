/** Owns the Electron process and its Vite server, unless using a standalone DIFM renderer. */
import { devStopSignals, launchChild, onDevStop } from './dev-process.ts';
import { watchDesktopMain } from './dev-restart.ts';
import path from 'node:path';
import { createServer } from 'vite';
import { devElectronPath } from './dev-app.ts';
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

function buildMain(fresh = false) {
  const pnpm = process.env['npm_execpath'];
  if (!pnpm) throw new Error('Start DIFM through pnpm.');
  return launchChild({ command: process.execPath, args: [pnpm, 'run', 'build:dev'], cwd: appRoot, env: { ...process.env, DIFM_DESKTOP_FRESH: fresh ? process.env['DIFM_DESKTOP_FRESH'] : undefined } });
}

async function runElectron({ url, close }: { url: string; close: () => Promise<void> }) {
  try {
    const command = devElectronPath(appRoot);
    return await watchDesktopMain({ appRoot,
      launch: () => launchChild({ command, args: ['.'], cwd: appRoot, env: { ...process.env, DIFM_RENDERER_URL: url } }),
      build: () => buildMain(),
    });
  } finally {
    await close();
  }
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
    for (const signal of devStopSignals) process.once(signal, stop);
    return 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE' && !/Port \d+ is already in use/u.test(String(error))) throw error;
    reportPortInUse({ port, url });
    return 0;
  }
}

async function startDesktop() {
  const build = buildMain(true);
  let stopped = false;
  const stop = () => { stopped = true; build.stop(); };
  const offStop = onDevStop(stop);
  let code: number;
  try { code = await build.exited; }
  finally { offStop(); }
  if (stopped) return 0;
  return code || await main({ port: Number(process.env['DIFM_DEV_PORT'] ?? 5178), env: process.env });
}

process.exitCode = await startDesktop();
