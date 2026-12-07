import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { packageInstall, PLUGIN_CHANNELS } from '../../contracts/plugins.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { pluginControlRequest } from '../../contracts/plugin-control.ts';
import type { ScopedControls } from './scoped-controls.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginSetup } from './setup-status.ts';
import { bindPackageCommands } from '@difm/extensions/tools';

export { bindTogglePlugin } from '@difm/extensions/tools';
type Ports = { registry: DesktopRegistry; packages: PluginPackages; mcp: ExternalMcp; changed: () => void; scoped?: ScopedControls };

const ipcActions = {
  list: 'listLocal', search: 'search', preview: 'previewUpload', bundled: 'prepareInstall', toggle: 'enable',
  connect: 'connect', file: 'file', layers: 'layers', saveNotes: 'saveNotes', improvement: 'saveImprovement',
  removeImprovement: 'removeImprovement', remove: 'remove', purge: 'trashData',
} as const;

export function registerPluginIpc(ports: Ports & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; setup: PluginSetup;
}) {
  const { registry, packages, ipcMain, assertSender } = ports;
  bindPackageCommands(ports);
  if (ports.scoped) {
    ipcMain.handle(PLUGIN_CHANNELS.controlSettings, async (event, raw: unknown) => {
      assertSender({ event });
      await packages.ready;
      const request = pluginControlRequest.parse(raw);
      return registry.invoke('plugin.controlSettings.' + request.type, request, userCall());
    });
  }
  for (const [key, command] of Object.entries(ipcActions)) {
    ipcMain.handle(PLUGIN_CHANNELS[key as keyof typeof ipcActions], async (event, raw: unknown) => {
      assertSender({ event });
      await packages.ready;
      const value = await registry.invoke('plugin.' + command, raw ?? {}, userCall());
      return value ?? undefined;
    });
  }
  ipcMain.handle(PLUGIN_CHANNELS.install, async (event, raw: unknown) => {
    assertSender({ event });
    await packages.ready;
    const { revision: _revision, ...details } = packages.installDetails(packageInstall.parse(raw));
    await registry.invoke('plugin.install', details, userCall());
  });
}
