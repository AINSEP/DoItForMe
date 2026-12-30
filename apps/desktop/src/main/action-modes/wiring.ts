import type { ActiveChatApproval } from '@difm/contracts';
import type { EvalBrowser } from '../../contracts/ainsep-browser.ts';
import type { BrowserWindow, Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DatabaseSync } from 'node:sqlite';
import { approvalLifetimeMs } from '@difm/contracts';
import { bindActionModeCommands } from '@difm/extensions/tools';
import { actionModeChannels, actionModeRequest, type RuntimeId } from '../../contracts/action-modes.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import type { ChatRunStore } from '../composition/bridges/chat-adapters.ts';
import {
  type PluginPackages, type bindActionRouter, bindActionModeRuntime, bindActionModeStore,
} from '../composition/bridges/extensions-adapters.ts';
import { bindActionRuntimes } from './runtimes.ts';

type Ports = {
  db: DatabaseSync; packages: PluginPackages; userData: string;
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void;
  publishChange: (input: { channel: string }) => void;
  integration: (id: string, tool: string) => boolean;
  t?: (key: string) => string;
  evalBrowser?: EvalBrowser;
  approveActive: ActiveChatApproval;
};

const installDetails = {
  'computer-use': ['Install the computer control runtime?', 'Download Cua Driver to this workspace. Desktop permissions are managed in your operating system.'],
} as const;

// This confirmation is reached from the owner-only action.settings command.
type InstallRuntime = Pick<Awaited<ReturnType<typeof bindActionRuntimes>>['computerRuntime'], 'ready' | 'install'> & {
  status(): Promise<{ supported: boolean }>;
};

type RuntimeApprovalPorts = Pick<Ports, 'window' | 'dialog' | 't' | 'approveActive'>;

async function approveRuntimeInstall(id: RuntimeId, { window, dialog, t, approveActive }: RuntimeApprovalPorts) {
  const [title, detail] = installDetails[id];
  const signal = AbortSignal.timeout(approvalLifetimeMs);
  const actionVerb = 'Download and install';
  const approval = approveActive({
    signal, descriptor: { id: 'action.installRuntime', metadata: { title, summary: detail, actionVerb } },
  });
  if (approval) return await approval && !signal.aborted;
  const parent = window();
  if (!parent || parent.isDestroyed()) throw new Error('Open Do It For Me to install the runtime.');
  const { response } = await dialog.showMessageBox(parent, { type: 'question', title, message: title, detail: t?.(detail) ?? detail,
    buttons: ['Cancel', actionVerb], cancelId: 0, defaultId: 0, signal });
  return response === 1 && !signal.aborted;
}

export async function installRuntime(id: RuntimeId, { computerRuntime: runtime }: { computerRuntime: InstallRuntime }, ports: RuntimeApprovalPorts) {
  if (!(await runtime.status()).supported || runtime.ready()) return;
  if (await approveRuntimeInstall(id, ports)) await runtime.install();
}

export function actionConsent(ports: Pick<Ports, 'window' | 'dialog' | 'focus' | 'approveActive'>): Pick<Parameters<typeof bindActionRouter>[0], 'ownerAvailable' | 'askOwner'> {
  return {
    ownerAvailable: () => { const parent = ports.window(); return Boolean(parent && !parent.isDestroyed()); },
    askOwner: async ({ title, target, signal, runId }) => {
      if (signal.aborted) return false;
      const summary = 'Allow the AI to use this action mode for this target.';
      const approval = ports.approveActive({
        signal, descriptor: { id: 'action.permission', metadata: {
          title: 'Allow this action mode?', summary, actionVerb: 'Allow',
        } },
        details: [{ label: 'Action mode', value: title, translateValue: true }, { label: 'Target', value: target }],
      }, runId);
      if (approval) return await approval && !signal.aborted;
      const parent = ports.window();
      if (!parent || parent.isDestroyed()) return false;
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
  return bindActionModeRuntime({ store, runtimes, packages, changed, consent: actionConsent(ports),
    integration: ports.integration, installRuntime: (id) => installRuntime(id, runtimes, ports) });
}
export type ActionModes = Awaited<ReturnType<typeof createActionModes>>;

export function wireActionModeIpc({ registry, modes, ipcMain, assertSender, runLink, display }: {
  display?: (rows: import('@difm/contracts').ActionAudit[]) => Promise<import('@difm/contracts').ActionAudit[]>;
  runLink: ChatRunStore['link']; registry: DesktopRegistry; modes: ActionModes; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  bindActionModeCommands<CommandCaller>({ registry, modes, runLink, enable: (id, caller) => registry.invoke('plugin.enable', { id, enabled: true }, caller) });
  ipcMain.handle(actionModeChannels.request, async (event, input) => {
    assertSender({ event });
    const request = actionModeRequest.parse(input);
    const result = await registry.invoke('action.settings', request, userCall());
    if (request.action !== 'audit' || !display) return result;
    const audit = result as ReturnType<ActionModes['store']['audit']>;
    return { ...audit, entries: await display(audit.entries) };
  });
}
