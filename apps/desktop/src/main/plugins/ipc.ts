import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { maxPackageBytes, packageFile, packageId, packageInstall, packageServer, PLUGIN_CHANNELS,
  pluginFamily, pluginImprovement, pluginNotes } from '../../contracts/plugins.ts';
import { emptyInput, jsonOutput, command, nativeOutput } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { pluginControlRequest } from '../../contracts/plugin-control.ts';
import type { ScopedControls } from './scoped-controls.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginSetup } from './setup-status.ts';

type Ports = { registry: DesktopRegistry; packages: PluginPackages; mcp: ExternalMcp; changed: () => void; scoped?: ScopedControls };
export function bindTogglePlugin({ packages, mcp, changed, scoped }: Omit<Ports, 'registry'>) {
  return async (input: { id: string; enabled: boolean }) => {
    await packages.toggle(input);
    if (!input.enabled) {
      scoped?.invalidate(input.id);
      mcp.disconnectPlugin(input);
    }
    changed();
    return input;
  };
}

const upload = z.strictObject({ family: pluginFamily, bytes: z.instanceof(Uint8Array).refine((bytes) => bytes.length > 0 && bytes.length <= maxPackageBytes) });

function registerPackageReads({ registry, packages, setup }: Ports & { setup: PluginSetup }) {
  registry.register(command({ output: jsonOutput, id: 'plugin.listLocal', input: emptyInput, risk: 'read', uiOnly: true,
    description: 'List local plugin installation records for the renderer.', apply: async () => {
      const plugins = packages.list();
      const issues = await setup(plugins);
      return plugins.map((plugin) => ({ ...plugin, setup: issues.get(plugin.id) ?? [] }));
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.file', input: packageFile, risk: 'read', uiOnly: true,
    description: 'Open an installed plugin file in the package inspector.', apply: packages.file }));
  registry.register(command({ output: jsonOutput, id: 'plugin.layers', input: packageId, risk: 'read', uiOnly: true,
    description: 'Read data and local overlay details in the plugin inspector.', apply: packages.layers }));
  registry.register(command({ ...nativeOutput, id: 'plugin.previewUpload', input: upload, inputSchema: {
    type: 'object', required: ['family', 'bytes'], properties: { family: { enum: ['agent', 'regular'] }, bytes: { type: 'string', contentEncoding: 'binary' } },
  }, risk: 'local-reversible', description: 'Preview a ZIP package selected by the user.', apply: packages.preview }));
}

function registerPackageWrites({ registry, packages, mcp, changed, scoped }: Ports) {
  const revision = (input: { id: string }) => {
    const { root, digest, version, enabled } = packages.get(input);
    return JSON.stringify([root, digest, version, enabled]);
  };
  registry.register(command({ output: jsonOutput, id: 'plugin.connect', input: packageServer, risk: 'external', revision, uiOnly: true,
    description: 'Connect a plugin server selected by the user.', apply: (input) => {
      const { id, server } = input;
      const { config, managedStdio } = packages.get(input).mcpServers.find(({ name }) => name === server) ?? {};
      if (!config) throw new Error('This server configuration is unavailable in Do It For Me.');
      return mcp.connectPlugin({ pluginId: id, server, config, managedStdio });
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.remove', input: packageId, risk: 'local-reversible', revision,
    description: 'Move an installed plugin package to Trash. The plugin will be disabled.', apply: async (input, caller) => {
      try {
        await packages.remove(input, caller);
        scoped?.invalidate(input.id);
        mcp.reconcilePlugin({ ...input, servers: [] });
      } finally { changed(); }
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.trashData', input: packageId, risk: 'local-reversible', uiOnly: true,
    description: 'Move a plugin’s local task data and saved answers to Trash.', apply: async (input, caller) => { await packages.trashData(input, caller); changed(); } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.saveNotes', input: pluginNotes, risk: 'local-reversible',
    description: 'Replace a plugin’s local notes. Read its notes first.', apply: (input, caller) => {
      if (caller.actor === 'agent' && !packages.enabled(input)) throw new Error('This plugin is unavailable or disabled.');
      packages.saveNotes(input, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.saveImprovement', input: pluginImprovement, risk: 'local-reversible',
    description: 'Save a replacement for a plugin skill or prompt as a local override.', apply: (input, { actor }) => {
      const agent = actor === 'agent';
      if (agent && !packages.enabled(input)) throw new Error('This plugin is unavailable or disabled.');
      if (agent && (packages.get(input).skills.some(({ file }) => file === input.file) || /(?:^skills\/|\/SKILL\.md$)/iu.test(input.file))) {
        throw new Error('Skill changes require owner review in Skills.');
      }
      return packages.saveImprovement({ ...input, agent });
    } }));
}

function registerOverlayRemoval({ registry, packages }: Ports) {
  registry.register(command({ output: jsonOutput, id: 'plugin.removeImprovement', input: packageFile, risk: 'local-reversible', background: true,
    description: 'Move a plugin file’s local improvement to Trash.',
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    revision: packages.improvementRevision, apply: packages.removeImprovement }));
}

const ipcActions = {
  list: 'listLocal', search: 'search', preview: 'previewUpload', bundled: 'prepareInstall', toggle: 'enable',
  connect: 'connect', file: 'file', layers: 'layers', saveNotes: 'saveNotes', improvement: 'saveImprovement',
  removeImprovement: 'removeImprovement', remove: 'remove', purge: 'trashData',
} as const;

export function registerPluginIpc(ports: Ports & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; setup: PluginSetup;
}) {
  const { registry, packages, ipcMain, assertSender } = ports;
  registerPackageReads(ports);
  registerPackageWrites(ports);
  registerOverlayRemoval(ports);
  const { scoped } = ports;
  if (scoped) {
    for (const input of pluginControlRequest.options) {
      const type = input.shape.type.value;
      registry.register(command({ output: jsonOutput, id: 'plugin.controlSettings.' + type, input, uiOnly: true,
        description: 'Manage a scoped plugin connection or its grants.',
        risk: type === 'connect' || type === 'disconnect' ? 'secret' : type === 'grant' ? 'local-reversible' : 'read',
        apply: async (request) => {
          const result = await scoped.settings(request);
          if (type === 'connect' || type === 'disconnect') ports.changed();
          return result;
        } }));
    }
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
