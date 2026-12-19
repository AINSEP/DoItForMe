import { revisionBinding, CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { maxPackageBytes, packageFile, packageId, packageServer, pluginFamily, pluginImprovement, pluginNotes,
  pluginControlRequest } from '@difm/contracts';
import { emptyInput, jsonOutput, command, nativeOutput, type DesktopRegistry } from '../commands.ts';
import type { ExternalMcp } from '../../adapters/external-mcp.ts';
import type { ScopedControls } from '../../adapters/plugins/scoped-controls.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import type { PluginSetup } from '../../adapters/plugins/setup-status.ts';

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
  }, risk: 'local-reversible', description: 'Preview a ZIP package selected by the user.', apply: async (input, caller) => {
    const { files = [], ...preview } = await packages.preview(input);
    // File contents are for the person's review modal; the agent gets the names only.
    return caller.actor === 'user' ? { ...preview, files } : { ...preview, files: files.slice(0, 100).map(({ relativePath }) => relativePath), fileCount: files.length };
  } }));
}

function registerPackageWrites({ registry, packages, mcp, changed, scoped }: Ports) {
  const revision = (input: { id: string }) => {
    const { root, digest, version, enabled } = packages.get(input);
    return JSON.stringify([root, digest, version, enabled]);
  };
  registry.register(command({ output: jsonOutput, id: 'plugin.connect', input: packageServer, risk: 'external', approvalBinding: revisionBinding('1', 'plugin.connect', packageServer, revision), uiOnly: true,
    description: 'Connect a plugin server selected by the user.', apply: (input) => {
      const { id, server } = input;
      const { config, managedStdio } = packages.get(input).mcpServers.find(({ name }) => name === server) ?? {};
      if (!config) throw new CommandRefusal('INPUT', 'This server configuration is unavailable in Do It For Me.');
      return mcp.connectPlugin({ pluginId: id, server, config, managedStdio });
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.remove', input: packageId, risk: 'destructive',
    approvalBinding: revisionBinding('1', 'plugin.remove', packageId, (input) => {
      const record = packages.find(input);
      return record ? JSON.stringify([record.root, record.digest, record.version, record.enabled]) : '';
    }),
    description: 'Uninstall a non-bundled plugin and remove its package files and registrations. Keeps tasks, notes, and local improvements.',
    apply: async (input) => {
      try {
        await packages.remove(input, ({ id }) => {
          scoped?.invalidate(id);
          mcp.disconnectPlugin({ id });
          mcp.reconcilePlugin({ id, servers: [] });
        });
      } finally { changed(); }
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.trashData', input: packageId, risk: 'local-reversible', approvalBinding: revisionBinding('1', 'plugin.trashData', packageId, revision),
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    description: 'Move a plugin’s local task data and saved answers to Trash. Use only when explicitly requested.',
    apply: async (input, caller) => { await packages.trashData(input, caller); changed(); } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.saveNotes', input: pluginNotes, risk: 'local-reversible',
    description: 'Replace a plugin’s local notes. Read its notes first.', apply: (input, caller) => {
      if (caller.actor === 'agent' && !packages.enabled(input)) throw new CommandRefusal('INPUT', 'This plugin is unavailable or disabled.');
      packages.saveNotes(input, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.saveImprovement', input: pluginImprovement, risk: 'local-reversible',
    description: 'Save a replacement for a plugin skill or prompt as a local override.', apply: (input, { actor }) => {
      const agent = actor === 'agent';
      if (agent && !packages.enabled(input)) throw new CommandRefusal('INPUT', 'This plugin is unavailable or disabled.');
      if (agent && (packages.get(input).skills.some(({ file }) => file === input.file) || /(?:^skills\/|\/SKILL\.md$)/iu.test(input.file))) {
        throw new CommandRefusal('INPUT', 'Skill changes require owner review in Skills.');
      }
      return packages.saveImprovement({ ...input, agent });
    } }));
}

function registerOverlayRemoval({ registry, packages }: Ports) {
  registry.register(command({ output: jsonOutput, id: 'plugin.removeImprovement', input: packageFile, risk: 'local-reversible', background: true,
    description: 'Move a plugin file’s local improvement to Trash.',
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'plugin.removeImprovement', packageFile, packages.improvementRevision), apply: packages.removeImprovement }));
}

export function bindPackageCommands(ports: Ports & { setup: PluginSetup }) {
  const { registry } = ports;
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
  }
}
