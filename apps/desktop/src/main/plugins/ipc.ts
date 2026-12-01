import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { maxPackageBytes, packageFile, packageInstall, packageServer, packageToggle, PLUGIN_CHANNELS, pluginFamily, type PluginFamily } from '../../contracts/plugins.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import type { PluginPackages } from './packages.ts';

function readPackageUpload({ input }: { input: unknown }) {
  const { family, bytes } = (input ?? {}) as { family?: PluginFamily; bytes?: Uint8Array };
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxPackageBytes) {
    throw new Error('Choose a ZIP package up to 32 MiB.');
  }
  return { family: pluginFamily.parse(family), bytes };
}

export function registerPluginIpc({ ipcMain, packages, mcp, assertSender }: {
  ipcMain: Pick<IpcMain, 'handle'>; packages: PluginPackages; mcp: ExternalMcp; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const handle = ({ channel, action }: { channel: string; action: (input: unknown) => unknown }) => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender({ event });
      return action(input);
    });
  };
  handle({ channel: PLUGIN_CHANNELS.list, action: () => packages.list() });
  handle({ channel: PLUGIN_CHANNELS.preview, action: (input) => packages.preview(readPackageUpload({ input })) });
  handle({ channel: PLUGIN_CHANNELS.install, action: (input) => packages.install(packageInstall.parse(input)) });
  handle({ channel: PLUGIN_CHANNELS.toggle, action: async (input) => {
    const toggle = packageToggle.parse(input);
    await packages.toggle(toggle);
    if (!toggle.enabled) mcp.disconnectPlugin({ id: toggle.id });
  } });
  handle({ channel: PLUGIN_CHANNELS.connect, action: (input) => {
    const { id, server } = packageServer.parse(input);
    const config = packages.get({ id }).mcpServers.find(({ name }) => name === server)?.config;
    if (!config) throw new Error('This server configuration is unavailable in DoItForMe.');
    return mcp.connectPlugin({ pluginId: id, server, config });
  } });
  handle({ channel: PLUGIN_CHANNELS.file, action: (input) => packages.file(packageFile.parse(input)) });
}
