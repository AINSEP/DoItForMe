import { z } from 'zod';
import { catalogInstall, catalogPlugin, packageId, packageToggle, pluginCatalogQuery, pluginListEntry, pluginListQuery } from '../../contracts/plugins.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { bindTogglePlugin } from '../plugins/ipc.ts';
import type { ScopedControls } from '../plugins/scoped-controls.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { registerAction } from './actions.ts';
import { command, type DesktopRegistry } from './service.ts';

export function registerPluginCatalog({ registry, packages, mcp, changed, scoped }: {
  registry: DesktopRegistry; packages: PluginPackages; mcp: ExternalMcp; changed: () => void; scoped?: ScopedControls;
}) {
  registry.register(command({ id: 'plugin.search', description: 'Search installed and available plugins by capability, name, skills, or a question. '
    + 'Returns full entries, at most 30. To see every plugin and whether it is installed or enabled, use plugin.list.',
    input: pluginCatalogQuery, output: z.array(catalogPlugin), risk: 'read',
    apply: async (query) => { await packages.ready; return packages.catalog.search(query); } }));
  registry.register(command({ id: 'plugin.list', description: 'List every plugin in one short answer: id, name, status (available, installed or enabled) and skill names. '
    + 'Pass status to keep only, for example, enabled plugins.',
    input: pluginListQuery, output: z.array(pluginListEntry), risk: 'read',
    apply: async ({ status }) => {
      await packages.ready;
      return packages.catalog.search({ query: '', limit: Number.MAX_SAFE_INTEGER }).filter((row) => !status || row.status === status)
        .map(({ id, name, status: state, family, skills }) => ({ id, name, status: state, family, skills: skills.map((skill) => skill.name) }));
    } }));
  registry.register(command({ id: 'plugin.describe', description: 'Read a catalog plugin, its skills, and whether it is installed or enabled.',
    input: packageId, output: catalogPlugin.nullable(), risk: 'read',
    apply: async (id) => { await packages.ready; return packages.catalog.describe(id); } }));
  registerAction(registry, { id: 'plugin.prepareInstall', description: 'Stage an available plugin. Pass the returned package details to plugin.install for approval.',
    input: packageId, risk: 'local-reversible', apply: async (id, caller) => {
      await packages.ready;
      const { update, ...preview } = await packages.previewBundled(id);
      return caller.actor === 'user' ? { ...preview, update } : preview;
    } });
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
    input: packageToggle, risk: 'external',
    riskFor: ({ id, enabled }, { actor }) => !enabled && actor === 'user' && scoped?.pending(id) ? 'local-reversible' : 'external',
    revision: (input) => {
      const { root, digest, version, enabled } = packages.get(input);
      return JSON.stringify([root, digest, version, enabled]);
    }, apply: bindTogglePlugin({ packages, mcp, changed, scoped }) });
}
