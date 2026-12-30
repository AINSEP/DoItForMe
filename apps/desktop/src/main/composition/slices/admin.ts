import { activityChannel, backupChannels, backupCreate, redactSecrets, setupChannels, type ActivityBridge, type ActivityRow, type HealthContribution, type SetupEngine } from '@difm/contracts';
import { createToolActivity, startTrashPurge, startWorkspaceBackups } from '@difm/admin/adapters';
import { registerActivityHistory, registerBackupCommands, registerDashboard, registerSetupCommands } from '@difm/admin/tools';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMainInvokeEvent } from 'electron';
import { userCall, type DesktopRegistry, type DesktopCommands } from '../../commands/service.ts';
import { registerTrashIpc } from '../../trash/ipc.ts';
import type { createAppValues } from '../../app-values.ts';
import type { createDesktopAgentRuntime } from '../../desktop-agent-runtime.ts';
import type { AssertSender } from '../transport/handle-ipc.ts';
import { bindAdminDashboard } from '../bridges/admin-dashboard.ts';
import { bindMemoryDiagnosticsCommand } from '../diagnostics/commands.ts';
import { createMemoryDiagnostics } from '../diagnostics/memory.ts';
import type { ServicePorts } from '../ports.ts';

type Transport = { registry: DesktopRegistry; ipcMain: ServicePorts['ipcMain']; assertSender: AssertSender };
const filters = [{ name: 'Do It For Me backup', extensions: ['difmbackup'] }];

function bindBackupFiles({ window: getWindow, dialog, downloads }: Pick<ServicePorts, 'window' | 'dialog' | 'downloads'>) {
  return {
    completed: downloads?.completed,
    saveFile: async (id: string) => {
      const window = getWindow();
      if (!window) return;
      const selection = await dialog.showSaveDialog(window, { title: 'Save workspace backup', defaultPath: downloads?.defaultPath(id) ?? id, filters });
      return selection.canceled ? undefined : selection.filePath;
    },
    pickFile: async () => {
      const window = getWindow();
      if (!window) return;
      const selection = await dialog.showOpenDialog(window, { title: 'Open workspace backup', properties: ['openFile'], filters });
      return selection.canceled ? undefined : selection.filePaths[0];
    },
  };
}

export async function bindAdmin(ports: ServicePorts & { locale?: () => string }, assertSender: (input: { event: IpcMainInvokeEvent }) => void,
  registry: DesktopRegistry, values: ReturnType<typeof createAppValues>, readyRuntime: ReturnType<typeof createDesktopAgentRuntime>) {
  if (ports.diagnostics) bindMemoryDiagnosticsCommand(registry, createMemoryDiagnostics({ platform: ports.platform,
    appKind: ports.browserUrl ? 'browser-host' : 'main', electronMetrics: ports.memoryMetrics, report: ports.diagnostics.record }));
  const engineHealth: HealthContribution<SetupEngine[], string | undefined> = { id: 'engines', check: async (engineId) => (await readyRuntime).setupEngines(engineId) };
  registerSetupCommands({ registry, values, engineHealth });
  for (const action of ['read', 'engines', 'complete'] as const) {
    ports.ipcMain.handle(setupChannels[action], (event) => {
      assertSender({ event });
      return registry.invoke('workspace.setup.' + action, {}, userCall());
    });
  }
  const backups = await startWorkspaceBackups({ ...ports, report: ports.diagnostics?.record, changed: () => ports.publishChange({ channel: backupChannels.changed }) });
  registerBackupCommands({ registry, backups, locale: ports.locale, ...bindBackupFiles(ports) });
  for (const action of ['list', 'create', 'schedule', 'download', 'restore', 'cancelRestore'] as const) {
    ports.ipcMain.handle(backupChannels[action], (event, input: unknown) => {
      assertSender({ event });
      if (action === 'create' && backupCreate.parse(input ?? {}).passphrase === undefined) {
        return registry.invoke('workspace.backup.createLocal', {}, userCall());
      }
      const args = action === 'schedule' && typeof input === 'string' ? { interval: input } : input ?? {};
      return registry.invoke('workspace.backup.' + action, args, userCall());
    });
  }
  return backups.close;
}

export const wireWorkspaceManagement = bindAdmin;

export function wireActivity({ db, registry, ipcMain, assertSender, display }: Transport & {
  db: DatabaseSync;
  display?: (rows: ActivityRow[]) => Promise<ActivityRow[]>;
}) {
  const activity = createToolActivity(db);
  registerActivityHistory({ registry, now: Date.now, list: activity.list, listForChat: activity.listForChat,
    redactTool: (name) => /^[\w.-]{1,160}$/u.test(name) ? redactSecrets({ input: name }, { redactPii: true }) : '[redacted tool name]' });
  ipcMain.handle(activityChannel, async (event, input: unknown) => {
    assertSender({ event });
    const page = await registry.invoke('activity.list', input, userCall()) as Awaited<ReturnType<ActivityBridge['list']>>;
    return display ? { ...page, rows: await display(page.rows) } : page;
  });
  return activity;
}

export function wireTrashMaintenance({ ipcMain, assertSender, ...ports }: Parameters<typeof registerTrashIpc>[0] & Transport & {
  historyReady: Promise<unknown>; logger: ServicePorts['logger']; report?: import('@difm/admin').AdminFailure;
}) {
  registerTrashIpc({ ...ports, ipcMain, assertSender });
  return startTrashPurge(ports);
}

export function mountDashboard({ commands, ...sources }: Parameters<typeof bindAdminDashboard>[0] & { commands: DesktopCommands }) {
  registerDashboard({ ...bindAdminDashboard(sources), now: Date.now, registry: commands.registry, navigate: (page, caller) => {
    if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
    else commands.navigate({ page });
  } });
}
