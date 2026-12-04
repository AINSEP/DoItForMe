import { z } from 'zod';
import { findPlugin, pluginTarget, resolvePluginId } from '../../features/first-call/contracts/index.ts';
import { catalogInstall, catalogPlugin, packageId, pluginCatalogQuery, pluginListEntry, pluginListQuery } from '../../contracts/plugins.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { bindTogglePlugin } from '../plugins/ipc.ts';
import type { ScopedControls } from '../plugins/scoped-controls.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { registerAction } from './actions.ts';
import { command, type DesktopRegistry } from './service.ts';

type CatalogPorts = {
  registry: DesktopRegistry; packages: PluginPackages; mcp: ExternalMcp; changed: () => void; scoped?: ScopedControls;
};

function registerPluginReads(registry: DesktopRegistry, packages: PluginPackages) {
  const catalogEntries = () => packages.catalog.search({ query: '', limit: Number.MAX_SAFE_INTEGER });
  registry.register(command({ id: 'plugin.search', description: 'Search installed and available plugins by capability, name, skills, or a question. '
    + 'Returns full entries, at most 30. To see every plugin and whether it is installed or enabled, use plugin.list.',
    input: pluginCatalogQuery.extend({ name: pluginTarget.shape.name }), example: { name: 'Action Items' }, output: z.array(catalogPlugin), risk: 'read',
    apply: async ({ name, ...query }) => {
      await packages.ready;
      if (!name) return packages.catalog.search(query);
      const entry = findPlugin({ name }, catalogEntries());
      return entry ? [entry] : [];
    } }));
  registry.register(command({ id: 'plugin.list', description: 'List every plugin in one short answer: id, name, status (available, installed or enabled) and skill names. '
    + 'Pass status to keep only, for example, enabled plugins.',
    input: pluginListQuery, output: z.array(pluginListEntry), risk: 'read',
    apply: async ({ status }) => {
      await packages.ready;
      return packages.catalog.search({ query: '', limit: Number.MAX_SAFE_INTEGER }).filter((row) => !status || row.status === status)
        .map(({ id, name, status: state, family, skills }) => ({ id, name, status: state, family, skills: skills.map((skill) => skill.name) }));
    } }));
  registry.register(command({ id: 'plugin.describe', description: 'Read a catalog plugin, its skills, and whether it is installed or enabled.',
    input: pluginTarget, example: { name: 'Action Items' }, risk: 'read',
    output: catalogPlugin.extend({ servers: z.array(z.string()), files: z.array(z.string()) }).nullable(),
    apply: async (target, { actor }) => {
      await packages.ready;
      const entry = findPlugin(target, catalogEntries());
      if (!entry) return null;
      const record = packages.listRecords().find(({ id }) => id === entry.id);
      const canRead = record && (actor === 'user' || record.enabled);
      return { ...entry, servers: canRead ? record.mcpServers.map(({ name }) => name) : [],
        files: canRead ? record.files.filter((file) => /\.(?:md|txt|json)$/iu.test(file)).slice(0, 150) : [] };
    } }));
  registerAction(registry, { id: 'plugin.prepareInstall', description: 'Stage an available plugin. Pass the returned package details to plugin.install for approval.',
    input: packageId, risk: 'local-reversible', apply: async (id, caller) => {
      await packages.ready;
      const { update, ...preview } = await packages.previewBundled(id);
      return caller.actor === 'user' ? { ...preview, update } : preview;
    } });
}

export function registerPluginCatalog({ registry, packages, mcp, changed, scoped }: CatalogPorts) {
  registerPluginReads(registry, packages);
  const installed = (target: z.output<typeof pluginTarget>) => ({ id: resolvePluginId(target, packages.listRecords()) });
  const toggle = bindTogglePlugin({ packages, mcp, changed, scoped });
  const installRevision = (input: z.infer<typeof catalogInstall>) => {
    const { revision, ...staged } = packages.installDetails(input);
    if (Object.entries(staged).some(([key, value]) => input[key as keyof typeof input] !== value)) {
      throw new Error('Package details changed. Stage the desired plugin again.');
    }
    return revision + ':' + staged.digest;
  };
  registerAction(registry, { id: 'plugin.install', description: 'Install the exact staged plugin archive. Newly installed plugins start disabled.',
    input: catalogInstall, risk: 'external', revision: installRevision, apply: async (input) => {
      installRevision(input);
      const result = await packages.install(input);
      if (result.updated) {
        scoped?.invalidate(result.id);
        mcp.reconcilePlugin({ id: result.id, servers: packages.get(result).mcpServers });
      }
      changed();
      return result;
    } });
  registerAction(registry, { id: 'plugin.enable', description: 'Enable or disable an installed plugin.',
    approvalCopy: { title: 'Change plugin availability', summary: 'Change whether this installed plugin is enabled.', actionVerb: 'Apply change' },
    input: pluginTarget.extend({ enabled: z.boolean() }), risk: 'external', example: { name: 'Action Items', enabled: true },
    approvalDetails: (input) => ({ ...installed(input), enabled: input.enabled }),
    revision: (input) => {
      const { id, root, digest, version, enabled } = packages.get(installed(input));
      return JSON.stringify([id, root, digest, version, enabled]);
    }, apply: (input) => toggle({ ...installed(input), enabled: input.enabled }) });
}
