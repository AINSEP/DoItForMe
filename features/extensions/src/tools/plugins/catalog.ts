import { revisionBinding } from '@difm/commands';
import { z } from 'zod';
import { ToolInputError } from '@jini-ai/core';
import { findPlugin, pluginTarget, resolvePluginId } from '@difm/contracts';
import { catalogInstall, catalogPlugin, packageId, pluginCatalogQuery, pluginListEntry, pluginListQuery, pluginSetupItems } from '@difm/contracts';
import type { ExternalMcp } from '../../adapters/external-mcp.ts';
import { bindTogglePlugin } from './packages.ts';
import type { ScopedControls } from '../../adapters/plugins/scoped-controls.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import type { PluginSetup } from '../../adapters/plugins/setup-status.ts';
import { jsonOutput } from '../commands.ts';
import { command, type DesktopRegistry } from '../commands.ts';

type CatalogPorts = {
  registry: DesktopRegistry; packages: PluginPackages; mcp: ExternalMcp; changed: () => void; setup: PluginSetup; scoped?: ScopedControls;
};

function registerPluginReads({ registry, packages, setup }: Pick<CatalogPorts, 'registry' | 'packages' | 'setup'>) {
  const catalogEntries = () => packages.catalog.search({ query: '', limit: Number.MAX_SAFE_INTEGER });
  registry.register(command({ id: 'plugin.search', description: 'Search installed and available plugins by capability, name, skills, or a question. '
    + 'Returns full entries, at most 30. latestVersion on an installed entry means a newer copy ships with the app. To see every plugin and whether it is installed or enabled, use plugin.list.',
    input: pluginCatalogQuery.extend({ name: pluginTarget.shape.name }), example: { name: 'Action Items' }, output: z.array(catalogPlugin), risk: 'read',
    apply: async ({ name, ...query }) => {
      await packages.ready;
      if (!name) return packages.catalog.search(query);
      const entry = findPlugin({ name }, catalogEntries());
      return entry ? [entry] : [];
    } }));
  registry.register(command({ id: 'plugin.list', description: 'List plugins with their enabled status and remaining setup instructions. '
    + 'Pass {"status":"enabled","needsSetup":true} to see enabled plugins that need setup.',
    input: pluginListQuery, output: z.array(pluginListEntry), risk: 'read',
    apply: async ({ status, needsSetup }) => {
      await packages.ready;
      const issues = await setup(packages.list());
      return catalogEntries().filter((row) => !status || row.status === status)
        .map(({ id, name, status: state, family, skills }) => ({ id, name, status: state, family, skills: skills.map((skill) => skill.name), setup: issues.get(id) ?? [] }))
        .filter((row) => needsSetup === undefined || needsSetup === Boolean(row.setup.length));
    } }));
  registry.register(command({ id: 'plugin.describe', description: 'Read a plugin’s status, skills, and setup instructions. Use this to guide the user through credentials, sign-in, or OS grants.',
    input: pluginTarget, example: { name: 'Action Items' }, risk: 'read',
    output: catalogPlugin.extend({ servers: z.array(z.string()), files: z.array(z.string()), setup: pluginSetupItems }).nullable(),
    apply: async (target, { actor }) => {
      await packages.ready;
      const entry = findPlugin(target, catalogEntries());
      if (!entry) return null;
      const record = packages.listRecords().find(({ id }) => id === entry.id);
      const canRead = record && (actor === 'user' || record.enabled);
      const issues = record ? (await setup([record])).get(record.id) ?? [] : [];
      return { ...entry, setup: issues, servers: canRead ? record.mcpServers.map(({ name }) => name) : [],
        files: canRead ? record.files.filter((file) => /\.(?:md|txt|json)$/iu.test(file)).slice(0, 150) : [] };
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.prepareInstall', description: 'Stage a catalog plugin for installation or update. Pass the returned package details to plugin.install for approval.',
    input: packageId, risk: 'local-reversible', apply: async (id, caller) => {
      await packages.ready;
      const { update, token, files = [], ...preview } = await packages.previewBundled(id);
      // The person reads file contents in the review modal; the agent gets the file names only.
      const forAgent = { installRequestId: token, files: files.slice(0, 100).map(({ relativePath }) => relativePath), fileCount: files.length };
      // The agent gets a staged package reference, not a credential. Preserve the renderer's upload contract.
      return caller.actor === 'user' ? { ...preview, token, update, files } : { ...preview, update, ...forAgent };
    } }));
}

export function registerPluginCatalog({ registry, packages, mcp, changed, setup, scoped }: CatalogPorts) {
  registerPluginReads({ registry, packages, setup });
  const installed = (target: z.output<typeof pluginTarget>) => ({ id: resolvePluginId(target, packages.listRecords()) });
  const toggle = bindTogglePlugin({ packages, mcp, changed, scoped });
  const installRevision = (input: z.infer<typeof catalogInstall>) => {
    const { revision, token: _token, ...staged } = packages.installDetails({ token: input.installRequestId });
    if (Object.entries(staged).some(([key, value]) => input[key as keyof typeof input] !== value)) {
      throw new ToolInputError({ message: 'Package details changed. Stage the desired plugin again.' });
    }
    return revision + ':' + staged.digest;
  };
  registry.register(command({ output: jsonOutput, id: 'plugin.install', description: 'Install or update from the exact staged plugin archive. Updates keep local improvements. Newly installed plugins start disabled.',
    input: catalogInstall, risk: 'external', approvalBinding: revisionBinding('1', 'plugin.install', catalogInstall, installRevision), apply: async (input) => {
      installRevision(input);
      const result = await packages.install({ token: input.installRequestId });
      if (result.updated) {
        scoped?.invalidate(result.id);
        mcp.reconcilePlugin({ id: result.id, servers: packages.get(result).mcpServers });
      }
      changed();
      return result;
    } }));
  registry.register(command({ output: jsonOutput, id: 'plugin.enable', description: 'Enable or disable an installed plugin.',
    approvalCopy: { title: 'Change plugin availability', summary: 'Change whether this installed plugin is enabled.', actionVerb: 'Apply change' },
    input: pluginTarget.extend({ enabled: z.boolean() }), risk: 'external', example: { name: 'Action Items', enabled: true },
    approvalDetails: (input) => ({ ...installed(input), enabled: input.enabled }),
    approvalBinding: revisionBinding('1', 'plugin.enable', pluginTarget.extend({ enabled: z.boolean() }), (input) => {
      const { id, root, digest, version, enabled } = packages.get(installed(input));
      return JSON.stringify([id, root, digest, version, enabled]);
    }), apply: (input) => toggle({ ...installed(input), enabled: input.enabled }) }));
}
