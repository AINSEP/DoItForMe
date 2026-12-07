export { registerDashboard as mountDashboard } from '../../dashboard.ts';
import { registerTrashIpc, startTrashPurge } from '../../trash/ipc.ts';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { activityChannel } from '../../../contracts/activity.ts';
import { registerActivityHistory } from '../../../features/activity-undo/main/index.ts';
import { redactSecrets } from '../../../contracts/redaction.ts';
import { createToolActivity } from '../../tool-activity.ts';
import { backupChannels } from '../../../contracts/workspace-backup.ts';
import { registerBackupIpc } from '../../backups/ipc.ts';
import { startWorkspaceBackups } from '../../backups/service.ts';
import { registerSetupIpc } from '../../workspace-setup.ts';
import { createAppValues } from '../../app-values.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { createDesktopAgentRuntime } from '../../desktop-agent-runtime.ts';
import type { ServicePorts } from '../ports.ts';

export async function wireWorkspaceManagement(ports: ServicePorts, assertSender: (input: { event: IpcMainInvokeEvent }) => void,
  registry: DesktopRegistry, values: ReturnType<typeof createAppValues>, readyRuntime: ReturnType<typeof createDesktopAgentRuntime>) {
  registerSetupIpc({ registry, ipcMain: ports.ipcMain, assertSender, values, engines: async () => (await readyRuntime).setupEngines() });
  const backups = await startWorkspaceBackups({ ...ports, changed: () => ports.publishChange({ channel: backupChannels.changed }) });
  registerBackupIpc({ ...ports, registry, backups, assertSender, getWindow: ports.window });
  return backups.close;
}

export function wireActivity({ db, registry, ipcMain, assertSender }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; registry: DesktopRegistry; ipcMain: ServicePorts['ipcMain'];
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const activity = createToolActivity(db);
  registerActivityHistory({ registry, list: activity.list, listForChat: activity.listForChat,
    redactTool: (name) => /^[\w.-]{1,160}$/u.test(name) ? redactSecrets({ input: name }, { redactPii: true }) : '[redacted tool name]' });
  ipcMain.handle(activityChannel, (event, input: unknown) => {
    assertSender({ event });
    return registry.invoke('activity.list', input, userCall());
  });
  return activity;
}

export function wireTrashMaintenance(ports: Parameters<typeof registerTrashIpc>[0] & { logger: ServicePorts['logger']; historyReady: Promise<unknown> }) {
  registerTrashIpc(ports);
  return startTrashPurge(ports);
}
