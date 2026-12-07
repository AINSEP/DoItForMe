import { redactError } from '../contracts/redaction.ts';
import { recoverWorkspaceRestore } from '../main/backups/restore.ts';
import { readFileSync, realpathSync } from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import open from 'open';
import { CHAT_CHANNELS } from '../contracts/bridge.ts';
import { browserDevAddress } from '../contracts/browser-dev-port.ts';
import { openExternalSafe } from '../contracts/external-link.ts';
import { startServices } from '../main/composition/index.ts';
import { claimProfile, ProfileInUse } from '../main/profile-lease.ts';
import { masterKeyEnv } from '../main/secrets.ts';
import { createBrowserClients } from './browser-clients.ts';
import { createBrowserPorts } from './browser-ports.ts';
import { createHttpServer } from './http-server.ts';
import { createIpcAdapter } from './ipc-adapter.ts';
import { createLocalAccess } from './local-access.ts';
import { createRpcHandler } from './rpc-http.ts';
import { resolveWebUserData } from './user-data.ts';
import { createWebRenderer } from './vite-renderer.ts';
import { createWordProcess } from './word-process.ts';

function listen({ server, port }: { server: Server; port: number }) {
  return new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve(); });
  });
}

async function closeServer({ server }: { server: Server }) {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

type HostOverrides = Pick<Parameters<typeof startServices>[0],
  'calendarProvider' | 'observeEvalEvent' | 'feedReader' | 'computerProvider' | 'computerControls' | 'transcriptionFixture' | 'evalBrowser'>;

async function startWebHost({ appRoot, origin, port, userData, version, env, ...overrides }: HostOverrides & {
  appRoot: string; origin: URL; port: number; userData: string; version: string; env: NodeJS.ProcessEnv;
}) {
  const access = createLocalAccess({ origin, externalToken: env['DIFM_AG_UI_EXTERNAL_TOKEN'] });
  const url = origin.href;
  const ipc = createIpcAdapter({ url });
  const clients = createBrowserClients({ url, protocol: access.protocol });
  const browser = createBrowserPorts({ ipc, clients }, overrides.evalBrowser ? { openUrl: async () => {
    throw new Error('Opening an external browser is disabled in this eval host.');
  } } : undefined);
  const renderer = await createWebRenderer({ appRoot, userData, token: access.token, port: String(port) });
  let services: Awaited<ReturnType<typeof startServices>> | undefined;
  let resolveReady!: (ready: boolean) => void;
  const ready = new Promise<boolean>((resolve) => { resolveReady = resolve; });
  const rpc = createRpcHandler({ ipc, media: browser.media });
  const server = createHttpServer({ access, clients, ipc, renderer, ready, widgetFrame: async (token) => services?.widgetFrame(token), chat: () => services?.chat, rpc: rpc.serve });
  const close = async () => {
    clients.close();
    await closeServer({ server });
    await rpc.drain();
    await Promise.all([services?.close(), renderer.close()]);
  };
  try {
    await listen({ server, port });
    services = await startServices({
      ...browser, ipcMain: ipc.ipcMain, sender: ipc.sender, commandNavigationTarget: ipc.sender.ownContents, word: createWordProcess({}),
      userData, browserUrl: url, appVersion: version, bundledDir: path.join(appRoot, 'dist', 'agent-plugins'), browserWidgets: true,
      unshareableOrigin: origin.origin, ...overrides,
      env: runtimeEnvironment({ env }), runtimeEnv: runtimeEnvironment({ env: process.env }), platform: process.platform, fetch, logger: console, focus: () => {},
      publishChange: clients.broadcast,
      publishInventory: ({ agents }) => clients.broadcast({ channel: CHAT_CHANNELS.inventoryChanged, args: [agents] }),
    });
    if (overrides.evalBrowser) console.info('[difm] Eval browser isolation active');
    resolveReady(true);
    return { close };
  } catch (error) {
    resolveReady(false);
    await close();
    throw error;
  }
}

function runtimeEnvironment({ env }: { env: NodeJS.ProcessEnv }) {
  const runtime = { ...env };
  delete runtime['DIFM_AG_UI_EXTERNAL_TOKEN'];
  return runtime;
}

function handleShutdown({ close }: Awaited<ReturnType<typeof startWebHost>>) {
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    void close().then(() => process.exit(0), (error: unknown) => {
      console.error('[difm] Browser shutdown failed', redactError(error));
      process.exit(1);
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

function openBrowser({ url, env }: { url: string; env: NodeJS.ProcessEnv }, { launch = open } = {}) {
  if (env['DIFM_DEV_OPEN'] !== '0') void openExternalSafe(url, launch).catch(() => console.warn('[difm] Open the printed URL in your browser.'));
}

export async function runBrowserHost({ env, appRoot, ...overrides }: HostOverrides & { env: NodeJS.ProcessEnv; appRoot: string }) {
  const { port, url } = browserDevAddress(env['DIFM_DEV_PORT']);
  const origin = new URL(url);
  const { productName, version } = JSON.parse(readFileSync(path.join(appRoot, 'package.json'), 'utf8')) as { productName: string; version: string };
  const userData = resolveWebUserData({ appName: productName, env, platform: process.platform });
  delete process.env[masterKeyEnv];
  delete process.env['DIFM_AG_UI_EXTERNAL_TOKEN'];
  try {
    const lease = claimProfile({ mode: 'Browser', userData });
    await recoverWorkspaceRestore(userData);
    const host = await startWebHost({ appRoot, origin, port, userData: realpathSync(userData), version, env, ...overrides });
    lease.ready({ port });
    handleShutdown(host);
    console.info(`DIFM browser listening at ${origin.href} (PID ${process.pid})`);
    if (!overrides.evalBrowser) openBrowser({ url: origin.href, env });
  } catch (error) {
    if (error instanceof ProfileInUse) {
      if (error.record.app !== 'Browser' || error.record.port !== port) {
        throw new Error('This data folder is already in use. Close the other DIFM instance or set a different DIFM_USER_DATA_DIR.');
      }
      console.info(`DIFM browser already running at ${url} (PID ${error.record.pid})`);
      if (!overrides.evalBrowser) openBrowser({ url, env });
    } else if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      console.info(`DIFM already running at ${origin.href}`);
    } else throw error;
  }
}

if (import.meta.main) await runBrowserHost({ env: { ...process.env }, appRoot: process.cwd() }).catch((error: unknown) => {
  console.error('[difm]', redactError(error));
  process.exit(1);
});
