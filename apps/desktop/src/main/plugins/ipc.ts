import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { maxPackageBytes, packageFile, packageId, packageInstall, packageServer, packageToggle, PLUGIN_CHANNELS,
  pluginFamily, pluginImprovement, pluginNotes, type PluginFamily } from '../../contracts/plugins.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import type { PluginPackages } from './packages.ts';

function readPackageUpload({ input }: { input: unknown }) {
  const { family, bytes } = (input ?? {}) as { family?: PluginFamily; bytes?: Uint8Array };
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxPackageBytes) {
    throw new Error('Choose a ZIP package up to 32 MiB.');
  }
  return { family: pluginFamily.parse(family), bytes };
}

export function bindTogglePlugin({ packages, mcp, changed }: {
  packages: PluginPackages; mcp: ExternalMcp; changed: () => void;
}) {
  return async (toggle: { id: string; enabled: boolean }) => {
    await packages.toggle(toggle);
    if (!toggle.enabled) mcp.disconnectPlugin({ id: toggle.id });
    changed();
  };
}

export function registerPluginIpc({ ipcMain, packages, mcp, assertSender, changed }: {
  ipcMain: Pick<IpcMain, 'handle'>; packages: PluginPackages; mcp: ExternalMcp; changed: () => void;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const handle = ({ channel, action }: { channel: string; action: (input: unknown) => unknown }) => {
    ipcMain.handle(channel, async (event, input: unknown) => {
      assertSender({ event });
      await packages.ready;
      return action(input);
    });
  };
  handle({ channel: PLUGIN_CHANNELS.list, action: () => packages.list() });
  handle({ channel: PLUGIN_CHANNELS.preview, action: (input) => packages.preview(readPackageUpload({ input })) });
  handle({ channel: PLUGIN_CHANNELS.install, action: async (input) => {
    const { id, updated } = await packages.install(packageInstall.parse(input));
    if (updated) mcp.reconcilePlugin({ id, servers: packages.get({ id }).mcpServers });
    changed();
  } });
  handle({ channel: PLUGIN_CHANNELS.toggle, action: (input) => bindTogglePlugin({ packages, mcp, changed })(packageToggle.parse(input)) });
  handle({ channel: PLUGIN_CHANNELS.connect, action: (input) => {
    const { id, server } = packageServer.parse(input);
    const config = packages.get({ id }).mcpServers.find(({ name }) => name === server)?.config;
    if (!config) throw new Error('This server configuration is unavailable in Do It For Me.');
    return mcp.connectPlugin({ pluginId: id, server, config });
  } });
  handle({ channel: PLUGIN_CHANNELS.file, action: (input) => packages.file(packageFile.parse(input)) });
  handle({ channel: PLUGIN_CHANNELS.layers, action: (input) => packages.layers(packageId.parse(input)) });
  handle({ channel: PLUGIN_CHANNELS.saveNotes, action: (input) => packages.saveNotes(pluginNotes.parse(input)) });
  handle({ channel: PLUGIN_CHANNELS.improvement, action: (input) => packages.saveImprovement(pluginImprovement.parse(input)) });
  handle({ channel: PLUGIN_CHANNELS.removeImprovement, action: (input) => packages.removeImprovement(packageFile.parse(input)) });
  handle({ channel: PLUGIN_CHANNELS.remove, action: async (input) => {
    const { id } = packageId.parse(input);
    try {
      await packages.remove({ id });
      mcp.reconcilePlugin({ id, servers: [] });
    } finally { changed(); }
  } });
  handle({ channel: PLUGIN_CHANNELS.purge, action: async (input) => { await packages.purge(packageId.parse(input)); changed(); } });
}
