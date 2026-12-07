import type { EvalBrowser } from '../../contracts/ainsep-browser.ts';
import type { BrowserWindow, Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DatabaseSync } from 'node:sqlite';
import { bindActionModeCommands } from '@difm/extensions/tools';
import { actionModeChannels, actionModeRequest, type ActionMode, type RuntimeId } from '../../contracts/action-modes.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import type { ChatRunStore } from '../chat-runs.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { bindActionRuntimes } from './runtimes.ts';
import { bindActionRouter } from './router.ts';
import { actionTarget, bindActionModeStore } from './store.ts';

type Ports = {
  db: DatabaseSync; packages: PluginPackages; userData: string;
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void;
  publishChange: (input: { channel: string }) => void;
  integration: (id: string, tool: string) => boolean;
  t?: (key: string) => string;
  evalBrowser?: EvalBrowser;
};

type Changes = { stop: (mode: ActionMode) => void; computer: (target?: string) => string | undefined };
const defaultChanges: Changes = { stop: () => {}, computer: () => undefined };
const installDetails = {
  'computer-use': ['Install the computer control runtime?', 'Download Cua Driver to this workspace. Desktop permissions are managed in your operating system.'],
} as const;

function matchesPlugin(packages: PluginPackages, { id, tool }: { id: string; tool: string }) {
  const plugin = packages.find({ id });
  if (!plugin?.enabled || !plugin.bundled) return false;
  const definitions = plugin.contributions;
  return Boolean((definitions?.chatTools && Object.hasOwn(definitions.chatTools, tool)) ||
    (definitions?.actions && Object.hasOwn(definitions.actions, tool)) ||
    plugin.mcpServers.some((server) => server.writeTools?.includes(tool)));
}

// This confirmation is reached from the owner-only action.settings command.
async function installRuntime(id: RuntimeId, runtimes: Awaited<ReturnType<typeof bindActionRuntimes>>, ports: Pick<Ports, 'window' | 'dialog' | 't'>) {
    const runtime = runtimes.computerRuntime;
    if (!(await runtime.status()).supported || runtime.ready()) return;
    const [title, detail] = installDetails[id];
    const parent = ports.window();
    if (!parent || parent.isDestroyed()) throw new Error('Open Do It For Me to install the runtime.');
    const { response } = await ports.dialog.showMessageBox(parent, { type: 'question', title, message: title, detail: ports.t?.(detail) ?? detail,
      buttons: ['Cancel', 'Download and install'], cancelId: 0, defaultId: 0, signal: AbortSignal.timeout(120_000) });
    if (response === 1) await runtime.install();
}

function actionConsent(ports: Pick<Ports, 'window' | 'dialog' | 'focus'>): Pick<Parameters<typeof bindActionRouter>[0], 'ownerAvailable' | 'askOwner'> {
  return {
    ownerAvailable: () => { const parent = ports.window(); return Boolean(parent && !parent.isDestroyed()); },
    askOwner: async ({ title, target, signal }) => {
      const parent = ports.window();
      if (!parent || parent.isDestroyed() || signal.aborted) return false;
      ports.focus();
      const { response } = await ports.dialog.showMessageBox(parent, {
        type: 'question', title, message: 'Allow the AI to use this action mode for this target?',
        detail: target, buttons: ['Cancel', 'Allow'], cancelId: 0, defaultId: 0, signal,
      });
      return response === 1 && !signal.aborted;
    },
  };
}

export async function createActionModes({ db, packages, userData, publishChange, ...ports }: Ports) {
  const changed = () => publishChange({ channel: actionModeChannels.changed });
  const store = bindActionModeStore(db, ports.evalBrowser);
  const runtimes = await bindActionRuntimes({ bundledDir: packages.bundledDir, userData, changed, report: packages.report });
  const active: Partial<Record<ActionMode, string>> = {};
  let hooks = defaultChanges;
  let sharedAvailable = () => false;
  const router = bindActionRouter({ store, changed,
    ...actionConsent(ports),
    resources: {
    plugin: (candidate) => matchesPlugin(packages, candidate) || ports.integration(candidate.id, candidate.tool),
    shared: () => active['browser-tab'],
    sharedAvailable: () => sharedAvailable(),
    computer: (target) => hooks.computer(target),
  } });
  const publishActive = (mode: ActionMode, target?: string) => {
    if (active[mode] === target) return;
    if (target) active[mode] = target;
    else delete active[mode];
    changed();
  };
  const permit = (mode: ActionMode, target: string, allow: boolean) => {
    store.permit(mode, actionTarget(mode, target), allow);
    if (!allow) hooks.stop(mode);
    changed();
  };
  const toggle = (mode: ActionMode, enabled: boolean) => {
    store.toggle(mode, enabled);
    if (!enabled) hooks.stop(mode);
    changed();
  };
  const runtimePlugin = (mode: ActionMode) => mode === 'computer' ? 'computer-use' : mode === 'plugin' ? null : 'browser-tab';
  const state = () => {
    const settings = store.settings();
    settings.enabled.computer &&= packages.enabled({ id: 'computer-use' });
    settings.enabled['browser-tab'] &&= packages.enabled({ id: 'browser-tab' });
    return { ...settings, active: { ...active } };
  };
  return { store, router, runtimes, publishActive, permit, toggle, state, changed,
    runtimePlugin, pluginEnabled: packages.enabled,
    attach: (next: Changes) => { hooks = next; },
    setSharedAvailable: (available: () => boolean) => { sharedAvailable = available; },
    stop: (mode: ActionMode) => hooks.stop(mode),
    install: (id: RuntimeId) => installRuntime(id, runtimes, ports), async remove() {
      hooks.stop('computer');
      await runtimes.computerRuntime.remove();
    },
    close: runtimes.close,
  };
}
export type ActionModes = Awaited<ReturnType<typeof createActionModes>>;

export function wireActionModeIpc({ registry, modes, ipcMain, assertSender, runLink }: {
  runLink: ChatRunStore['link']; registry: DesktopRegistry; modes: ActionModes; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  bindActionModeCommands<CommandCaller>({ registry, modes, runLink, enable: (id, caller) => registry.invoke('plugin.enable', { id, enabled: true }, caller) });
  ipcMain.handle(actionModeChannels.request, async (event, input) => {
    assertSender({ event });
    return registry.invoke('action.settings', actionModeRequest.parse(input), userCall());
  });
}
