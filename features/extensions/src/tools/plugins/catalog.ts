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
  registry.register(command({ id: 'plugin.search', description: 'Search installed and available catalog plugins by capability, name, skills, or question.\nUse when: discovering plugins for a task, checking if a bundled update exists (latestVersion), or looking up one plugin by exact name.\nDon\'t use when: listing every plugin with its enabled status and setup checklist — use plugin.list instead; or reading one plugin’s detailed setup steps and files — use plugin.describe instead.\nArguments: pluginCatalogQuery fields (query, limit, etc.) plus optional name (exact plugin name from pluginTarget; takes precedence over query when provided).\nReturns: Array of up to 30 full catalogPlugin entries (latestVersion indicates a newer bundled copy).\nSide effects: None; read-only.\nFails when: Input fails schema validation (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: find plugin, search extensions, browse catalog.\nExamples: "Find a plugin that extracts action items"; "Search available plugins for transcription."',
    input: pluginCatalogQuery.extend({ name: pluginTarget.shape.name }), example: { name: 'Action Items' }, output: z.array(catalogPlugin), risk: 'read',
    apply: async ({ name, ...query }) => {
      await packages.ready;
      if (!name) return packages.catalog.search(query);
      const entry = findPlugin({ name }, catalogEntries());
      return entry ? [entry] : [];
    } }));
  registry.register(command({ id: 'plugin.list', description: 'List plugins with their installation/enabled status, family, skills, and remaining setup items.\nUse when: auditing installed, available, or enabled plugins, or finding enabled plugins needing setup ({"status":"enabled","needsSetup":true}).\nDon\'t use when: searching by capability or keyword — use plugin.search instead; or reading full setup guidance and files for one plugin — use plugin.describe instead.\nArguments: Optional status filter and optional needsSetup boolean per pluginListQuery.\nReturns: Array of pluginListEntry items containing id, name, status, family, skills (names), and setup (outstanding issues array).\nSide effects: None; read-only.\nFails when: Input fails validation (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: list plugins, installed extensions, plugin setup status.\nExamples: "Show all my installed plugins"; "Which enabled plugins still need setup?"',
    input: pluginListQuery, output: z.array(pluginListEntry), risk: 'read',
    apply: async ({ status, needsSetup }) => {
      await packages.ready;
      const issues = await setup(packages.list());
      return catalogEntries().filter((row) => !status || row.status === status)
        .map(({ id, name, status: state, family, skills }) => ({ id, name, status: state, family, skills: skills.map((skill) => skill.name), setup: issues.get(id) ?? [] }))
        .filter((row) => needsSetup === undefined || needsSetup === Boolean(row.setup.length));
    } }));
  registry.register(command({ id: 'plugin.describe', description: 'Read a single plugin’s status, skills, MCP servers, readable files, and setup instructions.\nUse when: inspecting one plugin in detail or guiding the user through credentials, sign-in, or OS permissions.\nDon\'t use when: searching across all plugins — use plugin.search instead; listing all plugins — use plugin.list instead; or reading the contents of a plugin file — use plugin.readFile instead.\nArguments: pluginTarget (plugin id or name, e.g. {"name":"Action Items"}).\nReturns: Detailed plugin object with catalog fields, setup items, servers (enabled plugins or user caller), and up to 150 .md/.txt/.json file paths, or null if not found.\nSide effects: None; read-only.\nFails when: Input fails validation (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: plugin details, setup instructions, extension info.\nExamples: "How do I finish setting up the Action Items plugin?"; "Show me the skills and setup steps for this plugin."',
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
  registry.register(command({ output: jsonOutput, id: 'plugin.prepareInstall', description: 'Stage a catalog plugin archive for review before installation or update.\nUse when: preparing a plugin from plugin.search or plugin.list so its staged package details and installRequestId can be passed to plugin.install.\nDon\'t use when: completing the installation after staging — use plugin.install instead; or enabling an already-installed plugin — use plugin.enable instead.\nArguments: id (catalog package ID per packageId).\nReturns: Staged preview with update flag and, for agents, installRequestId, up to 100 relative file paths, and fileCount (full files and token for user callers).\nSide effects: Stages the bundled archive in memory for approval; does not install, overwrite, or enable the plugin.\nFails when: Package ID is unknown or invalid (INPUT) or undo is running (BUSY).\nKeywords: stage plugin, preview install, prepare extension update.\nExamples: "Prepare the Deepgram plugin for installation"; "Stage the update for this catalog plugin."',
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
  registry.register(command({ output: jsonOutput, id: 'plugin.install', description: 'Install or update a plugin from an exact previously staged archive.\nUse when: completing installation or update using the staged details and installRequestId returned by plugin.prepareInstall.\nDon\'t use when: staging a plugin first — use plugin.prepareInstall instead; or turning an installed plugin on/off — use plugin.enable instead.\nArguments: catalogInstall object (installRequestId and exact staged package metadata from plugin.prepareInstall).\nReturns: Installed plugin result (including id and updated flag).\nSide effects: Prompts for external approval, installs or updates the plugin (preserving local improvements; new plugins start disabled), invalidates scoped caches, and reconciles MCP servers on updates.\nFails when: Staged package details changed or token is invalid (ToolInputError), input is invalid (INPUT), approval is declined/stale (CommandApprovalError / CHANGED), or undo is running (BUSY).\nKeywords: install plugin, update extension, add tool package.\nExamples: "Install the plugin I just staged"; "Apply the update for this plugin."',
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
  registry.register(command({ output: jsonOutput, id: 'plugin.enable', description: 'Enable or disable an installed plugin globally.\nUse when: turning an installed plugin on so its skills and tools can run, or turning it off globally.\nDon\'t use when: installing a plugin not yet on disk — use plugin.prepareInstall and plugin.install instead; or excluding an agent plugin in just one chat — use chat.excludeAgentPlugins instead.\nArguments: pluginTarget (id or name) and enabled (boolean, e.g. {"name":"Action Items","enabled":true}).\nReturns: Toggle result for the plugin.\nSide effects: Prompts for external approval, changes the plugin’s global enabled state, and updates MCP servers and scoped controls; does not uninstall plugin files.\nFails when: Plugin target is not installed or invalid (INPUT), approval is declined/stale (CommandApprovalError / CHANGED), or undo is running (BUSY).\nKeywords: enable plugin, disable extension, turn on plugin.\nExamples: "Turn on the Action Items plugin"; "Disable that installed plugin."',
    approvalCopy: { title: 'Change plugin availability', summary: 'Change whether this installed plugin is enabled.', actionVerb: 'Apply change' },
    input: pluginTarget.extend({ enabled: z.boolean() }), risk: 'external', example: { name: 'Action Items', enabled: true },
    approvalDetails: (input) => ({ ...installed(input), enabled: input.enabled }),
    approvalBinding: revisionBinding('1', 'plugin.enable', pluginTarget.extend({ enabled: z.boolean() }), (input) => {
      const { id, root, digest, version, enabled } = packages.get(installed(input));
      return JSON.stringify([id, root, digest, version, enabled]);
    }), apply: (input) => toggle({ ...installed(input), enabled: input.enabled }) }));
}
