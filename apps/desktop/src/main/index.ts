import { desktopUpdates } from './app-updates.ts';
import { restoreBeforeOpen } from './search/database-write.ts';
import { NOTES_CHANNELS } from '../contracts/notes.ts';
import { attachStickyWindows } from './stickies/windows.ts';
import { installMainStallWatchdog } from './composition/diagnostics/stall-watchdog.ts';
import { bindProcessIncidents } from './composition/diagnostics/process-incidents.ts';
import { diagnosticId } from './composition/diagnostics/reporter.ts';
import { catalogStartupCopy } from './composition/diagnostics/catalog.ts';
import { createDiagnostics, installHostFatalHandlers, type Diagnostics } from './composition/diagnostics/index.ts';
import { bindDesktopMcpUiSandbox } from './mcp-ui-sandbox.ts';
import { recoverWorkspaceRestore } from './composition/bridges/admin-storage.ts';
/** Electron window and application lifecycle. */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Notification, powerMonitor, protocol, session, shell, utilityProcess, type Event } from 'electron';
import { applyDockIcon } from '@jini-ai/desktop-host/electron/windows';
import { CHAT_CHANNELS, type DesktopAgentSummary } from '../contracts/bridge.ts';
import { openExternalSafe } from '../contracts/external-link.ts';
import { hashFromWorkspaceLink } from '@difm/contracts';
import { pathToFileURL } from 'node:url';
import { startServices, type CompositionServices } from './composition/index.ts';
import { dispatchIpc } from './composition/transport/dispatch-ipc.ts';
import { registerLibraryScheme } from './composition/transport/library-video.ts';
import { isTrustedFrameUrl, resolveRendererTarget } from './renderer-target.ts';
import { masterKeyEnv } from '@difm/contracts';
import { claimProfile, ProfileInUse } from './profile-lease.ts';
import { bindBackgroundResidency } from './background-residency.ts';
import { nativeComputerControls } from './computer-use/native-controls.ts';
import { bindDownloads, trackDownload } from './downloads.ts';
import { installMicrophonePermissions } from '@jini-ai/desktop-host/electron';
import { wireNativeSpeech } from './native-speech.ts';
import { COMMAND_CHANNELS } from '../contracts/commands.ts';
import { bindHeldUnload, bindWindowDrain, createMainWindow, holdQuit, type HeldUnload } from './window.ts';

const distDir = path.resolve(import.meta.dirname, '..');
const devIcon = app.isPackaged ? undefined : path.join(distDir, '..', 'build', 'icon.png');
const target = resolveRendererTarget({
  isPackaged: app.isPackaged,
  devUrl: process.env['DIFM_RENDERER_URL'],
  indexFile: path.join(distDir, 'renderer', 'index.html'),
});
const isTrustedFrame = ({ frameUrl }: { frameUrl: string }): boolean => isTrustedFrameUrl({ target, frameUrl });
let diagnostics: Diagnostics | undefined;
let mainWindow: BrowserWindow | undefined;
let heldUnload: HeldUnload | undefined;
let stickyWindows: ReturnType<typeof attachStickyWindows> | undefined;
let desktopServicesReady = false;
let prepareWindowClose: CompositionServices['closeWindow'] | undefined;
let pendingWorkspaceRoute: string | undefined;

const openWithShell = (url: string) => shell.openExternal(url);

function showWorkspaceRoute() {
  const window = mainWindow;
  const hash = pendingWorkspaceRoute;
  if (!window || !hash || window.webContents.isLoadingMainFrame()) return;
  pendingWorkspaceRoute = undefined;
  // A served page has the route as its path. A file page cannot, so it follows `#` there.
  const url = target.kind === 'url' ? new URL(hash, target.url) : pathToFileURL(target.file);
  if (target.kind !== 'url') url.hash = hash;
  void window.loadURL(url.href).catch((error: unknown) => diagnostics?.record({ operation: 'workspace.deep_link', error }));
}

function acceptWorkspaceLink(values: readonly string[]) {
  for (const value of values) {
    const hash = hashFromWorkspaceLink(value);
    if (!hash) continue;
    pendingWorkspaceRoute = hash;
    if (desktopServicesReady) focusExistingWindow();
    showWorkspaceRoute();
    return;
  }
}

function openMainWindow(): void {
  if (mainWindow) return;
  mainWindow = createMainWindow({
    BrowserWindow, preloadPath: path.join(distDir, 'preload', 'preload.cjs'), target,
    icon: process.platform === 'darwin' ? undefined : devIcon, openExternal: openWithShell, record: diagnostics?.record,
  });
  const contents = mainWindow.webContents;
  contents.on('did-finish-load', showWorkspaceRoute);
  bindWindowDrain(mainWindow, () => prepareWindowClose?.(contents), diagnostics?.record);
  heldUnload = bindHeldUnload(mainWindow, ipcMain);
  mainWindow.once('closed', () => { mainWindow = undefined; });
}

function focusExistingWindow(): void {
  const window = mainWindow;
  if (!window) {
    if (desktopServicesReady) openMainWindow();
    return;
  }
  if (window.isMinimized()) window.restore();
  window.focus();
}

function watchMainStalls(diagnostics: Diagnostics) {
  const { log } = diagnostics;
  const stalls = installMainStallWatchdog((stall) => log.add({
    ...stall, id: diagnosticId(), time: new Date().toISOString(), code: 'MAIN_STALL',
  }));
  app.once('will-quit', stalls.close);
}

function desktopMetrics() {
  return {
    backupConditions: () => ({
      idleSeconds: powerMonitor.getSystemIdleTime(), onBattery: powerMonitor.isOnBatteryPower(),
    }),
    memoryMetrics: () => app.getAppMetrics(),
  };
}

function startDesktopDownloads() {
  const downloads = bindDownloads({ directory: app.getPath('downloads'), reveal: (file) => shell.showItemInFolder(file),
    openFolder: (folder) => shell.openPath(folder), changed: () => publishChange({ channel: COMMAND_CHANNELS.changed }) });
  // Every app window shares this session, so a download from any of them is recorded.
  session.defaultSession.on('will-download', (_event, item) => trackDownload(item, downloads));
  return downloads;
}

function bindUpdates(userData: string, quitForUpdate: (afterDrain: () => boolean) => void) {
  const updates = desktopUpdates({
    isPackaged: app.isPackaged, windowsStore: Boolean(process.windowsStore), platform: process.platform, userData,
    quitIdle: () => desktopServicesReady,
    // Once drained, a failed or timed-out native handoff just finishes quitting.
    quit: (afterDrain) => desktopServicesReady ? quitForUpdate(afterDrain) : app.quit(),
    changed: () => publishChange({ channel: COMMAND_CHANNELS.changed }),
  });
  app.once('will-quit', updates.willQuit);
  return updates;
}

function closeServicesOnQuit({ close, diagnostics }: { close: () => Promise<void>; diagnostics: Diagnostics }) {
  const stop = (afterDrain?: () => boolean) => close().catch((error: unknown) => diagnostics.record({ operation: 'desktop.shutdown', error }))
    // Trace rows from the shutdown itself are committed last; closeTraces is bounded and never rejects.
    .then(() => diagnostics.closeTraces()).finally(() => {
      app.removeListener('before-quit', drain);
      // A page still waiting on a save that never answered would cancel this quit.
      mainWindow?.destroy();
      if (!afterDrain?.()) app.quit();
    });
  const drain = holdQuit({ window: () => mainWindow, unload: () => heldUnload, stop });
  app.on('before-quit', drain);
  // Scope the handoff to this save attempt. A refused save must leave a later ordinary quit alone.
  return (afterDrain: () => boolean) => drain(undefined, afterDrain);
}

function publishInventory({ agents }: { agents: DesktopAgentSummary[] }): void {
  const contents = mainWindow?.webContents;
  if (!contents || contents.isDestroyed()) return;
  const frame = contents.mainFrame;
  if (frame && !frame.detached && isTrustedFrame({ frameUrl: frame.url })) contents.send(CHAT_CHANNELS.inventoryChanged, agents);
}

function publishChange({ channel }: { channel: string }): void {
  if (channel === NOTES_CHANNELS.changed) stickyWindows?.refresh();
  const contents = mainWindow?.webContents;
  if (!contents || contents.isDestroyed()) return;
  const frame = contents.mainFrame;
  if (frame && !frame.detached && isTrustedFrame({ frameUrl: frame.url })) contents.send(channel);
}

function configureDesktopProfile(): boolean {
  const envOverride = !app.isPackaged && process.env['DIFM_USER_DATA_DIR']?.trim();
  const userDataOverride = envOverride ? path.resolve(envOverride) : app.commandLine.getSwitchValue('user-data-dir');
  if (path.isAbsolute(userDataOverride)) {
    mkdirSync(userDataOverride, { recursive: true, mode: 0o700 });
    app.setPath('userData', userDataOverride);
    app.setPath('sessionData', userDataOverride);
    return false;
  }
  const appData = app.getPath('appData');
  const legacy = path.join(appData, 'DoItForMe');
  const current = app.getPath('userData');
  if (current === path.join(appData, app.getName()) && !existsSync(current) && existsSync(legacy)) app.setPath('userData', legacy);
  return true;
}

function notificationSettingsAction() {
  if (process.platform === 'win32') return () => shell.openExternal('ms-settings:notifications');
  if (process.platform !== 'darwin') return;
  const bundleId = process.execPath.includes(path.sep + '.dev-app' + path.sep) ? 'ai.doitforme.dev' : app.isPackaged ? 'ai.difm.desktop' : 'com.github.Electron';
  return () => shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=' + encodeURIComponent(bundleId));
}

function stickyWindowIpc(dispatch: Diagnostics['dispatch']) {
  return { ...dispatchIpc({ ipcMain, dispatch }), removeHandler: (channel: string) => ipcMain.removeHandler(channel) };
}

registerLibraryScheme({ protocol });
// Resolve the existing profile before changing the development display name.
const standardProfile = configureDesktopProfile();
if (!app.isPackaged) app.setName('Do It For Me');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const background = bindBackgroundResidency({ app, standardProfile, focus: focusExistingWindow });
  app.on('second-instance', (_event, args) => { focusExistingWindow(); acceptWorkspaceLink(args); });
  app.on('open-url', (event, url) => {
    if (!hashFromWorkspaceLink(url)) return;
    event.preventDefault();
    acceptWorkspaceLink([url]);
  });
  acceptWorkspaceLink(process.argv);
  app.on('window-all-closed', () => {
    if (!background.isResident()) app.quit();
  });
  app.on('activate', () => {
    if (desktopServicesReady && !mainWindow) openMainWindow();
  });
  // Registered first, so no window ever loads with Electron's grant-everything default.
  void app.whenReady().then(() => {
  installMicrophonePermissions({ session: session.defaultSession, isTrustedFrame });
  wireNativeSpeech({ ipcMain, isTrustedFrame, platform: process.platform, userData: app.getPath('userData'),
    resources: app.isPackaged ? process.resourcesPath : undefined });
});
  void app.whenReady().then(async () => {
    bindDesktopMcpUiSandbox(protocol, target);
    if (devIcon) {
      app.setAboutPanelOptions({ applicationName: app.getName(), applicationVersion: app.getVersion(), version: '', iconPath: devIcon });
      applyDockIcon({ dock: app.dock, iconPath: devIcon, reportFailure: () => {} });
    }
    const userData = app.getPath('userData');
    claimProfile({ userData, mode: 'Desktop' });
    diagnostics = await createDiagnostics({ userData, version: app.getVersion(), isPackaged: app.isPackaged, env: process.env, role: 'main' });
    installHostFatalHandlers({ reporter: diagnostics.reporter, exit: ({ code }) => app.exit(code) });
    bindProcessIncidents({ app, diagnostics, userData, version: app.getVersion() });
    watchMainStalls(diagnostics);
    await recoverDatabases(userData, diagnostics);
    const env = { ...process.env };
    delete process.env[masterKeyEnv];
    const updates = bindUpdates(userData, (afterDrain) => quitForUpdate(afterDrain));
    const services = await startServices({ updates, allowReleaseCheck: app.isPackaged, downloads: startDesktopDownloads(),
      ...desktopMetrics(),
      diagnostics, userData, appVersion: app.getVersion(), bundledDir: path.join(app.isPackaged ? process.resourcesPath : distDir, 'agent-plugins'),
      unshareableOrigin: target.kind === 'url' ? new URL(target.url).origin : undefined,
      env, runtimeEnv: process.env, platform: process.platform, ipcMain, protocol, dialog, systemLocale: () => app.getLocale(), shell, word: utilityProcess,
      stickyDesktop: true, window: () => mainWindow, computerControls: nativeComputerControls(() => mainWindow, diagnostics.dispatch), sender: { ownContents: () => mainWindow?.webContents, isTrustedFrame },
      notification: { native: { Notification, platform: process.platform, development: !app.isPackaged,
        openPost: (url) => openExternalSafe(url, openWithShell), openSettings: notificationSettingsAction(),
        setWindowsAppId: ({ id }) => app.setAppUserModelId(id) } },
      focus: focusExistingWindow, background: background.attach, publishChange, publishInventory, fetch, logger: console,
      schedulePower: ({ suspend, resume }) => {
        powerMonitor.on('suspend', suspend);
        powerMonitor.on('resume', resume);
        return () => {
          powerMonitor.removeListener('suspend', suspend);
          powerMonitor.removeListener('resume', resume);
        };
      },
    });
    prepareWindowClose = services.closeWindow;
    const windows = stickyWindows = attachStickyWindows({ ...services.stickyDesktop, target, ipcMain: stickyWindowIpc(diagnostics.dispatch),
      preload: path.join(distDir, 'preload', 'sticky-window.cjs'), report: (error) => diagnostics?.record({ operation: 'sticky.window', error }) });
    const quitForUpdate = closeServicesOnQuit({ diagnostics, close: async () => {
      desktopServicesReady = false;
      windows.close();
      await services.close();
    } });
    if (app.isPackaged) app.setAsDefaultProtocolClient('difm');
    desktopServicesReady = true;
    updates.start();
    if (!background.startHidden()) openMainWindow();
  }).catch(async (error: unknown) => {
    if (diagnostics) diagnostics.record({ operation: 'desktop.startup', error });
    else console.error(catalogStartupCopy(error instanceof ProfileInUse));
    await diagnostics?.closeTraces();
    app.exit(1);
  });
}

async function recoverDatabases(userData: string, diagnostics: Diagnostics) {
  await recoverWorkspaceRestore(userData, diagnostics.record);
  await restoreBeforeOpen(path.join(userData, 'app.db'), dialog).catch((error: unknown) => {
    diagnostics.record({ operation: 'storage.sql.restore', error });
    dialog.showErrorBox('Database restore failed', 'The requested snapshot could not be restored. Check the snapshot and try again.');
  });
}
