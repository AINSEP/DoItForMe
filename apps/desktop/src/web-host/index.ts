import { catalogStartupCopy } from '../main/composition/diagnostics/catalog.ts';
import { createDiagnostics, installHostFatalHandlers, type Diagnostics, type DiagnosticPorts } from '../main/composition/diagnostics/index.ts';
import { recoverWorkspaceRestore } from '../main/composition/bridges/admin-storage.ts';
import { readFileSync, realpathSync } from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import open from 'open';
import { CHAT_CHANNELS } from '../contracts/bridge.ts';
import { browserDevAddress } from '../contracts/browser-dev-port.ts';
import { openExternalSafe } from '../contracts/external-link.ts';
import { startServices } from '../main/composition/index.ts';
import { claimProfile, ProfileInUse } from '../main/profile-lease.ts';
import { masterKeyEnv } from '@difm/contracts';
import { createBrowserClients } from './browser-clients.ts';
import { createBrowserPorts } from './browser-ports.ts';
import { createHttpServer } from './http-server.ts';
import { createIpcAdapter } from './ipc-adapter.ts';
import { createLocalAccess } from './local-access.ts';
import { createRpcHandler } from './rpc-http.ts';
import { resolveWebUserData } from './user-data.ts';
import { createWebRenderer } from './create-renderer.ts';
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

type HostOverrides = Partial<Pick<Parameters<typeof startServices>[0], 'bundledDir'>> & Pick<Parameters<typeof startServices>[0],
  'bindEvalWorkspace' | 'observeEvalEvent' | 'observeToolCatalog' | 'feedReader' | 'computerProvider' | 'computerControls' | 'transcriptionFixture' | 'evalBrowser'> & { diagnosticPorts?: DiagnosticPorts };

function bindLocalAccess(local: ReturnType<typeof createLocalAccess>, clients: ReturnType<typeof createBrowserClients>,
  ipc: ReturnType<typeof createIpcAdapter>): import('../main/local-access.ts').LocalAccessHost {
  return { mcpToken: local.mcpToken, update: (mode) => {
    local.update(mode);
    if (mode !== 'locked') return;
    const response = ipc.current()?.response;
    if (response && !response.headersSent) local.setCookie(response);
    clients.disconnectAnonymous();
  } };
}

function browserBackupConditions(server: Server) {
  // The loopback host has no Electron power monitor. Count browser requests
  // as activity so a due backup waits for a quiet workspace here too.
  let lastRequest = performance.now();
  server.on('request', () => { lastRequest = performance.now(); });
  return () => ({ idleSeconds: (performance.now() - lastRequest) / 1000, onBattery: false });
}

async function startWebHost({ appRoot, origin, port, userData, version, env, diagnostics, startupPhase, ...overrides }: HostOverrides & {
  appRoot: string; origin: URL; port: number; userData: string; version: string; env: NodeJS.ProcessEnv; diagnostics: Diagnostics; startupPhase?: (phase: string) => void;
}) {
  // Refuse anonymous upgrades until the profile has supplied its effective mode.
  const local = createLocalAccess({ origin, initialMode: 'locked', outsidePageLoads: env['DIFM_DEV_OUTSIDE_PAGE'] === '1' });
  const { access } = local;
  const url = origin.href;
  const ipc = createIpcAdapter({ url });
  const clients = createBrowserClients({ url });
  const browser = createBrowserPorts({ ipc, clients }, overrides.evalBrowser ? { openUrl: async () => {
    throw new Error('Opening an external browser is disabled in this eval host.');
  } } : undefined);
  const renderer = await createWebRenderer({ appRoot, userData, port: String(port), liveReload: env['DIFM_DEV_HMR'] === '1' });
  startupPhase?.('rendererReady');
  let services: Awaited<ReturnType<typeof startServices>> | undefined;
  let resolveReady!: (ready: boolean) => void;
  const ready = new Promise<boolean>((resolve) => { resolveReady = resolve; });
  const rpc = createRpcHandler({ ipc, media: browser.media, diagnostics });
  const server = createHttpServer({ diagnostics, access, clients, ipc, renderer, ready, widgetFrame: async (token) => services?.widgetFrame(token), chat: () => services?.chat, rpc: rpc.serve });
  const backupConditions = browserBackupConditions(server);
  const close = async () => {
    clients.close();
    await closeServer({ server });
    await rpc.drain();
    await Promise.all([services?.close(), renderer.close()]);
  };
  try {
    await listen({ server, port });
    startupPhase?.('loopbackBound');
    services = await startServices({
      backupConditions,
      localAccess: bindLocalAccess(local, clients, ipc),
      ...browser, diagnostics, startupPhase, ipcMain: ipc.ipcMain, sender: ipc.sender, commandNavigationTarget: ipc.sender.ownContents, word: createWordProcess(),
      allowReleaseCheck: true, userData, browserUrl: url, appVersion: version, bundledDir: path.join(appRoot, 'dist', 'agent-plugins'), browserWidgets: true,
      unshareableOrigin: origin.origin, ...overrides,
      env: runtimeEnvironment({ env }), runtimeEnv: runtimeEnvironment({ env: process.env }), platform: process.platform, fetch, logger: console, focus: () => {},
      publishChange: clients.broadcast,
      publishInventory: ({ agents }) => clients.broadcast({ channel: CHAT_CHANNELS.inventoryChanged, args: [agents] }),
    });
    startupPhase?.('commandsMounted');
    if (overrides.evalBrowser) console.info('[difm] Eval browser isolation active');
    resolveReady(true);
    return { close, launchUrl: local.launchUrl() };
  } catch (error) {
    resolveReady(false);
    await close();
    await diagnostics?.closeTraces();
    throw error;
  }
}

function runtimeEnvironment({ env }: { env: NodeJS.ProcessEnv }) {
  const runtime = { ...env };
  delete runtime['DIFM_AG_UI_EXTERNAL_TOKEN'];
  return runtime;
}

function handleShutdown({ close, diagnostics }: Awaited<ReturnType<typeof startWebHost>> & { diagnostics: Diagnostics }) {
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    // The shutdown's own trace rows (and its error, if any) are committed before exit; closeTraces is bounded and never rejects.
    void close().then(() => 0, (error: unknown) => {
      diagnostics.record({ operation: 'browser.shutdown', error });
      return 1;
    }).then(async (code) => {
      await diagnostics.closeTraces();
      process.exit(code);
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

function openBrowser({ url, env }: { url: string; env: NodeJS.ProcessEnv }, { launch = open } = {}) {
  if (env['DIFM_DEV_OPEN'] !== '0') void openExternalSafe(url, launch).catch(() => console.warn('[difm] Open the printed URL in your browser.'));
}

export async function runBrowserHost({ env, appRoot, ...overrides }: HostOverrides & { env: NodeJS.ProcessEnv; appRoot: string }) {
  const startupPhase = env['DIFM_OM_STARTUP_TIMING'] === '1'
    ? (phase: string) => console.info('[difm:om-startup] ' + JSON.stringify({ [phase]: Math.round(performance.now()) }))
    : undefined;
  startupPhase?.('entry');
  const { port, url } = browserDevAddress(env['DIFM_DEV_PORT']);
  const origin = new URL(url);
  const { productName, version } = JSON.parse(readFileSync(path.join(appRoot, 'package.json'), 'utf8')) as { productName: string; version: string };
  const userData = resolveWebUserData({ appName: productName, env, platform: process.platform });
  const diagnosticEnv = { ...env };
  delete process.env[masterKeyEnv];
  delete process.env['DIFM_AG_UI_EXTERNAL_TOKEN'];
  let diagnostics: Diagnostics | undefined;
  let uninstallFatal: (() => void) | undefined;
  try {
    const lease = claimProfile({ mode: 'Browser', userData });
    diagnostics = await createDiagnostics({ userData, version, ports: overrides.diagnosticPorts, isPackaged: false, env: diagnosticEnv, role: 'site-server' });
    uninstallFatal = installHostFatalHandlers({ reporter: diagnostics.reporter });
    await recoverWorkspaceRestore(userData, diagnostics.record);
    startupPhase?.('profileReady');
    const host = await startWebHost({ appRoot, origin, port, userData: realpathSync(userData), version, env, diagnostics, startupPhase, ...overrides });
    lease.ready({ port });
    handleShutdown({ ...host, diagnostics });
    console.info(`DIFM browser listening at ${origin.href} (PID ${process.pid})`);
    if (!overrides.evalBrowser) openBrowser({ url: host.launchUrl, env });
  } catch (error) {
    uninstallFatal?.();
    try {
      if (reuseBrowserHost({ error, origin, port, env, evaluation: Boolean(overrides.evalBrowser) })) return;
      diagnostics?.record({ operation: 'browser.startup', error });
      throw error;
    } finally { await diagnostics?.closeTraces(); }
  }
}

function reuseBrowserHost({ error, origin, port, env, evaluation }: {
  error: unknown; origin: URL; port: number; env: NodeJS.ProcessEnv; evaluation: boolean;
}) {
  if (error instanceof ProfileInUse) {
    if (error.record.app !== 'Browser' || error.record.port !== port) return false;
    console.info(`DIFM browser already running at ${origin.href} (PID ${error.record.pid})`);
    if (!evaluation) openBrowser({ url: origin.href, env });
    return true;
  }
  if ((error as NodeJS.ErrnoException | null)?.code !== 'EADDRINUSE') return false;
  console.info(`DIFM already running at ${origin.href}`);
  return true;
}

if (import.meta.main) await runBrowserHost({ env: { ...process.env }, appRoot: process.cwd() }).catch((error: unknown) => {
  console.error(catalogStartupCopy(error instanceof ProfileInUse));
  process.exit(1);
});
