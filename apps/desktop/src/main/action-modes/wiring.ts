import type { BrowserWindow, Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { actionMode, actionModeChannels, actionModeRequest, actionRoute, type ActionChoice, type ActionMode, type RuntimeId } from '../../contracts/action-modes.ts';
import { command, userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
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
};

type Changes = { stop: (mode: ActionMode) => void; computer: (target?: string) => string | undefined };
const defaultChanges: Changes = { stop: () => {}, computer: () => undefined };
const installDetails = {
  'browser-tab': ['Install isolated browsing?', 'Download browser-use, a managed Python runtime, and Chromium to this workspace.'],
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
    const runtime = runtimes.get(id);
    if (!(await runtime.status()).supported || runtime.ready()) return;
    const [title, detail] = installDetails[id];
    const parent = ports.window();
    if (!parent || parent.isDestroyed()) throw new Error('Open Do It For Me to install the runtime.');
    const { response } = await ports.dialog.showMessageBox(parent, { type: 'question', title, message: title, detail: ports.t?.(detail) ?? detail,
      buttons: ['Cancel', 'Download and install'], cancelId: 0, defaultId: 0, signal: AbortSignal.timeout(120_000) });
    if (response === 1) await runtime.install();
}

export async function createActionModes({ db, packages, userData, publishChange, ...ports }: Ports) {
  const changed = () => publishChange({ channel: actionModeChannels.changed });
  const store = bindActionModeStore(db);
  const runtimes = await bindActionRuntimes({ bundledDir: packages.bundledDir, userData, changed });
  const active: Partial<Record<ActionMode, string>> = {};
  let hooks = defaultChanges;
  let sharedAvailable = () => false;
  const router = bindActionRouter({ ...ports, store, changed, resources: {
    plugin: (candidate) => matchesPlugin(packages, candidate) || ports.integration(candidate.id, candidate.tool),
    shared: () => active['browser-tab'],
    sharedAvailable: () => sharedAvailable(),
    isolated: () => runtimes.browserSupported && packages.find({ id: 'browser-tab' })?.enabled === true,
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
    settings.enabled['isolated-browser'] &&= packages.enabled({ id: 'browser-tab' });
    return { ...settings, browser: store.browser(), active: { ...active } };
  };
  return { store, router, runtimes, publishActive, permit, toggle, state, changed,
    runtimePlugin, pluginEnabled: packages.enabled,
    attach: (next: Changes) => { hooks = next; },
    setSharedAvailable: (available: () => boolean) => { sharedAvailable = available; },
    stop: (mode: ActionMode) => hooks.stop(mode),
    install: (id: RuntimeId) => installRuntime(id, runtimes, ports), async remove(id: RuntimeId) {
      hooks.stop(id === 'browser-tab' ? 'isolated-browser' : 'computer');
      await runtimes.get(id).remove();
    },
    close: runtimes.close,
  };
}
export type ActionModes = Awaited<ReturnType<typeof createActionModes>>;

async function enableModePlugin(registry: DesktopRegistry, modes: ActionModes, mode: ActionMode, caller: CommandCaller) {
  const id = modes.runtimePlugin(mode);
  if (id && !modes.pluginEnabled({ id })) await registry.invoke('plugin.enable', { id, enabled: true }, caller);
}

const choice = z.object({ mode: actionMode, target: z.string(), permission: z.enum(['allowed', 'ask']), active: z.boolean() }).nullable();
const preview = z.object({ choice, announcement: z.string().nullable() });
const announcements = { plugin: null, 'browser-tab': 'Switching to Browser tab…',
  'isolated-browser': 'Switching to Isolated browser…', computer: 'Switching to Computer control…' } as const;
const proposed = (plan: ActionChoice | null) => ({ choice: plan, announcement: plan && announcements[plan.mode] });

async function runtimeRequest(modes: ActionModes, { action, id }: { action: 'runtime' | 'install' | 'remove'; id: RuntimeId }) {
  if (action === 'install') await modes.install(id);
  if (action === 'remove') await modes.remove(id);
  return modes.runtimes.get(id).status();
}

function registerActionSettings({ registry, modes, runLink }: { registry: DesktopRegistry; modes: ActionModes; runLink: ChatRunStore['link'] }) {
  registry.register(command({ id: 'action.route', description: 'Choose the safest capable action mode. Supply a discovered plugin and exact tool if it can serve this task. Say the returned announcement before using the selected mode. Owner permissions still apply.',
    input: actionRoute, output: preview, risk: 'read', apply: (input) => proposed(modes.router.route(input)),
  }));
  registry.register(command({ id: 'action.settings', description: 'Read or change Settings → How the AI can act. Read browser state, site permissions, runtime status and audit, choose the preferred provider, toggle or stop a browser or request a runtime download. Owners approve site access.',
    input: actionModeRequest, output: z.unknown(), risk: 'local-reversible',
    approvalCopy: { title: 'Enable browser access?', summary: 'Allow this browser provider to be used from chat.', actionVerb: 'Enable browser' },
    riskFor: (input) => input.action === 'toggle' && input.enabled ? 'external'
      : ['state', 'audit', 'preview', 'runtime'].includes(input.action) ? 'read' : 'local-reversible',
    apply: async (input, caller) => {
      if (caller.actor === 'agent') {
        if (!caller.chatScope?.browserChat || ('mode' in input && input.mode !== 'browser-tab' && input.mode !== 'isolated-browser') ||
          ('id' in input && input.id !== 'browser-tab')) throw new Error('Manage browser settings from an interactive chat.');
        if (input.action === 'permission' && input.allowed) {
          if (input.mode !== 'isolated-browser' || !caller.chatScope.approveInChat) throw new Error('The owner must grant access from the browser companion.');
          await modes.router.consent({ mode: input.mode, target: actionTarget(input.mode, input.target), caller });
          return modes.state();
        }
      }
      if ('id' in input) return runtimeRequest(modes, input);
      switch (input.action) {
        case 'state': return modes.state();
        case 'audit': {
          const audit = modes.store.audit();
          return { ...audit, runs: audit.runs.map((run) => ({ ...run, ...runLink(run.id) })) };
        }
        case 'preview': return modes.router.route(input.input);
        case 'toggle':
          if (input.enabled) await enableModePlugin(registry, modes, input.mode, caller);
          modes.toggle(input.mode, input.enabled);
          break;
        case 'permission': modes.permit(input.mode, input.target, input.allowed); break;
        case 'browser': modes.store.prefer(input.mode); modes.changed(); break;
        case 'stop': modes.stop(input.mode); break;
      }
      return modes.state();
    },
  }));
}

export function wireActionModeIpc({ registry, modes, ipcMain, assertSender, runLink }: {
  runLink: ChatRunStore['link']; registry: DesktopRegistry; modes: ActionModes; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  registerActionSettings({ registry, modes, runLink });
  ipcMain.handle(actionModeChannels.request, async (event, input) => {
    assertSender({ event });
    return registry.invoke('action.settings', actionModeRequest.parse(input), userCall());
  });
}
