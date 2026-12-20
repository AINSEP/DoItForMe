import { expectedMissing } from '../failures.ts';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { planAgentPluginUpdate } from '@jini-ai/agent-plugins/lifecycle';
import { z } from 'zod';
import { pluginId } from '@difm/contracts';
import { readAgentPackageServers, type bindAgentPackages } from './agent-packages.ts';
import { readAgentPluginCatalogs } from './catalog-i18n.ts';
import { hashUiFiles, readPluginContributions } from './contributions.ts';
import type { PluginRecord, PluginRegistry } from './registry.ts';
import { taskDefinitions, type PluginTaskData } from '../plugin-task-port.ts';

type Ports = { registry: PluginRegistry; agent: ReturnType<typeof bindAgentPackages>; taskData: PluginTaskData };
type Entry = { sourceDir: string; localDirectory?: string; id?: string; name?: string; namespace?: string; reviewedPages?: Record<string, string>; enabledByDefault?: boolean };
const reviews = z.record(pluginId, z.record(z.string(), z.hash('sha256')));
/** catalog.json: explicit entries for bundled local or upstream plugins. */
const dependencies = z.record(pluginId, z.union([
  z.string().max(120).transform((name) => ({ name, enabledByDefault: false, source: 'upstream' as const })),
  z.strictObject({ name: z.string().max(120), enabledByDefault: z.boolean().default(false), source: z.enum(['local', 'upstream']).default('upstream') }),
]));

async function entries({ bundledDir, resolveUpstream }: { bundledDir: string; resolveUpstream: (id: string) => string }): Promise<Entry[]> {
  const reviewFile = await readFile(path.join(bundledDir, 'reviewed-pages.json'), 'utf8').catch((error: unknown) => { if (expectedMissing(error)) return '{}'; throw error; });
  const approved = reviews.parse(JSON.parse(reviewFile));
  const index = await readFile(path.join(bundledDir, 'catalog.json'), 'utf8').catch((error: unknown) => { if (expectedMissing(error)) return '{}'; throw error; });
  const catalog = dependencies.parse(JSON.parse(index));
  const local = (await readdir(bundledDir, { withFileTypes: true })).filter((file) => file.isDirectory() && !['skill-sources', 'engine-adapters'].includes(file.name))
    .map(({ name: id }) => {
      const entry = catalog[id];
      return { sourceDir: path.join(bundledDir, id), localDirectory: path.join(bundledDir, id), reviewedPages: approved[id],
        ...(entry?.source === 'local' && { id, name: entry.name, enabledByDefault: entry.enabledByDefault }) };
    });
  const upstream = Object.entries(catalog).filter(([, entry]) => entry.source === 'upstream').map(([id, { name, enabledByDefault }]) => ({
    id, name, namespace: 'jini', enabledByDefault,
    sourceDir: resolveUpstream(id),
  }));
  return [...local, ...upstream];
}

export async function seedBundledAgentCatalog({ registry, agent, taskData, warn, bundledDir, resolveUpstream }: Ports & {
  bundledDir: string; resolveUpstream: (id: string) => string; warn: (input: { id: string; error: unknown }) => void;
}) {
  const catalog = await entries({ bundledDir, resolveUpstream });
  const batchSize = 4;
  for (let start = 0; start < catalog.length; start += batchSize) {
    const batch = catalog.slice(start, start + batchSize);
    // Previews use independent staging directories. Keep installs and registry writes in catalog order.
    const previews = await Promise.allSettled(batch.map((entry) => prepare({ agent, entry })));
    for (const [index, preview] of previews.entries()) {
      const entry = batch[index]!;
      const report = (error: unknown) => warn({ error, id: entry.id ?? path.basename(entry.sourceDir) });
      if (preview.status === 'rejected') report(preview.reason);
      else await seedOne({ registry, agent, taskData, entry, prepared: preview.value }).catch(report);
    }
  }
}

async function prepare({ agent, entry }: Pick<Ports, 'agent'> & { entry: Entry }) {
  const { bytes, sha256 } = await agent.pack({ sourceDir: entry.sourceDir }, { excludeNames: ['__tests__', 'node_modules', '.DS_Store'] });
  const archive = { bytes, bundled: true } as const;
  const preview = await agent.load({ ...archive, previewOnly: true });
  return { archive, sha256, preview };
}

async function seedOne({ registry, agent, taskData, entry, prepared }: Ports & {
  entry: Entry; prepared: Awaited<ReturnType<typeof prepare>>;
}) {
  const { archive, sha256, preview } = prepared;
  const id = pluginId.parse(preview.pluginId);
  const version = requireVersion({ expected: entry.id, id, version: preview.version });
  const installed = registry.get({ id });
  if (registry.reserved({ id })) return;
  const files = await agent.files(archive);
  const contributions = readPluginContributions({ files });
  const mcpServers = readAgentPackageServers({ files, id }, { bundled: true, namespace: entry.namespace, localDirectory: entry.localDirectory });
  const i18n = readAgentPluginCatalogs(files);
  if (await refreshIfCurrent({ registry, installed, entry, digest: sha256, mcpServers, i18n })) return;
  if (!canReplace({ installed, version, digest: sha256, replaces: contributions?.replacesDigests })) return;
  const result = await agent.load({ ...archive, previewOnly: false });
  const name = displayName({ entry, declared: contributions?.displayName, preview: preview.displayName, id });
  const record = bundledRecord({ result, id, name, version, sha256, contributions, uiFiles: hashUiFiles(files, contributions?.ui), mcpServers, reviewedPages: entry.reviewedPages, i18n });
  taskData.publish({ record, definitions: taskDefinitions({ content: files.get('plugin.json')?.toString('utf8') }),
    enabledOnInstall: contributions?.enabledByDefault ?? entry.enabledByDefault });
}

function bundledRecord({ result, id, name, version, sha256, contributions, uiFiles, mcpServers, reviewedPages, i18n }: {
  result: Awaited<ReturnType<Ports['agent']['load']>>; id: string; name: string; version: string; sha256: string;
} & Pick<PluginRecord, 'contributions' | 'uiFiles' | 'mcpServers' | 'reviewedPages' | 'i18n'>): Omit<PluginRecord, 'enabled'> {
  return { id, name, version, digest: sha256, root: result.packageRoot, family: 'agent', bundled: true, contributions, uiFiles, reviewedPages, i18n,
    description: result.summary ?? result.description ?? '', files: result.files, mcpServers,
    skills: result.skills.map(({ name, skillPath }) => ({ name, file: skillPath })) };
}

async function refreshIfCurrent({ registry, installed, entry, digest, mcpServers, i18n }: {
  registry: PluginRegistry; installed?: PluginRecord; entry: Entry; digest: string;
} & Pick<PluginRecord, 'mcpServers' | 'i18n'>) {
  if (!installed || !isDeepStrictEqual(installed.reviewedPages, entry.reviewedPages)) return false;
  if (!await isCurrent({ installed, digest, sourceDir: entry.sourceDir })) return false;
  if (installed.bundled && (JSON.stringify(mcpServers) !== JSON.stringify(installed.mcpServers)
    || !isDeepStrictEqual(i18n, installed.i18n))) registry.publish({ ...installed, mcpServers, i18n });
  return true;
}

function displayName({ entry, declared, preview, id }: { entry: Entry; declared?: string; preview?: string; id: string }) {
  return declared ?? entry.name ?? preview ?? id;
}

function requireVersion({ expected, id, version }: { expected?: string; id: string; version?: string }) {
  if ((expected && expected !== id) || !version) throw new Error('Unexpected bundled plugin identity.');
  return version;
}

async function isCurrent({ installed, digest, sourceDir }: { installed: PluginRecord; digest: string; sourceDir: string }) {
  if (installed.mcpServers.some(({ config, managedStdio }) => managedStdio && !currentLaunch({ config, sourceDir }))) return false;
  return installed.digest === digest && (await lstat(installed.root).catch((error: unknown) => { if (expectedMissing(error)) return undefined; throw error; }))?.isDirectory() === true;
}

function currentLaunch({ config, sourceDir }: { config: PluginRecord['mcpServers'][number]['config']; sourceDir: string }) {
  const entry = config?.transport === 'stdio' && config.command === process.execPath && config.args[0];
  return typeof entry === 'string' && entry.startsWith(`${sourceDir}${path.sep}`);
}

function isDowngrade({ installed, version, digest }: { installed: PluginRecord; version: string; digest: string }) {
  const { id, root } = installed;
  return planAgentPluginUpdate({
    installed: { pluginId: id, version: installed.version, archiveDigest: installed.digest ?? path.basename(root) },
    candidate: { pluginId: id, version, archiveDigest: digest },
  }).action === 'downgrade-refused';
}

function canReplace({ installed, version, digest, replaces }: { installed?: PluginRecord; version: string; digest: string; replaces?: string[] }) {
  return !installed || Boolean((installed.bundled || (installed.digest && replaces?.includes(installed.digest))) && !isDowngrade({ installed, version, digest }));
}
