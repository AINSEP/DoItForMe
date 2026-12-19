import { CHANGED, CommandRefusal } from '@difm/commands';
import type { ImportedSkill } from '../skills/package.ts';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { planAgentPluginUpdate } from '@jini-ai/agent-plugins/lifecycle';
import { snapshotSitePluginPackage } from '@jini-ai/plugins/host/node';
import { pluginId, type InstalledPackage, type PackagePreview, type PackageUpload } from '@difm/contracts';
import { readAgentPackageServers, type bindAgentPackages } from './agent-packages.ts';
import type { bindRegularPackages } from './regular-packages.ts';
import { hashUiFiles, readPluginContributions } from './contributions.ts';
import type { PluginRecord, PluginRegistry } from './registry.ts';
import { readPluginCatalogs } from './catalog-i18n.ts';
import { readText } from './search-metadata.ts';
import { catalogSources } from './search-index.ts';
import { taskDefinitions, type PluginTaskData } from '../plugin-task-port.ts';
import { retiredAgentPluginId } from './retired.ts';
import type { ReviewFile } from '../../core/package-review.ts';

type CatalogUpload = PackageUpload & { bundledArchive?: true; namespace?: string };
type Draft = CatalogUpload & Omit<PackagePreview, 'token'> & { digest: string; mcpServers: InstalledPackage['mcpServers'];
  definitions: ReturnType<typeof taskDefinitions>; contributions?: Package['contributions']; uiFiles?: Package['uiFiles']; files?: ReviewFile[] };

const reviewLimits = { files: 400, fileBytes: 256 * 1024, totalBytes: 4 * 1024 * 1024 };

/** The package's own files, read-only, so a person can read the code before installing it. */
export function reviewFiles(files: ReadonlyMap<string, Buffer>): ReviewFile[] {
  let budget = reviewLimits.totalBytes;
  return [...files.keys()].sort((a, b) => Number(b === 'plugin.json') - Number(a === 'plugin.json') || a.localeCompare(b))
    .slice(0, reviewLimits.files).map((relativePath): ReviewFile => {
      const bytes = files.get(relativePath)!;
      if (bytes.includes(0)) return { relativePath, content: null, unavailableReason: 'Binary file' };
      if (bytes.byteLength > reviewLimits.fileBytes || bytes.byteLength > budget) return { relativePath, content: null, unavailableReason: 'Too large to preview' };
      budget -= bytes.byteLength;
      return { relativePath, content: bytes.toString('utf8') };
    });
}
type Package = Omit<PluginRecord, 'enabled'>;
type Installers = { agent: ReturnType<typeof bindAgentPackages>; regular: ReturnType<typeof bindRegularPackages> };
type Ports = Installers & {
  bundledDir: string; registry: PluginRegistry; taskData: PluginTaskData;
  exclusive: <T>(input: { work: () => Promise<T> }) => Promise<T>;
};

function parseInstallId(value: unknown) {
  const id = pluginId.parse(value);
  if (id === retiredAgentPluginId) throw new CommandRefusal('UNAVAILABLE', 'This plugin is no longer available in Do It For Me.');
  return id;
}

async function previewPackage({ agent, regular, input }: Installers & { input: CatalogUpload }): Promise<Draft> {
  if (input.family === 'agent') {
    const archive = { bytes: input.bytes, bundled: input.bundledArchive === true };
    const info = await agent.load({ ...archive, previewOnly: true });
    const id = parseInstallId(info.pluginId);
    const files = await agent.files(archive);
    const content = files.get('plugin.json')?.toString('utf8');
    const ui = readPluginContributions({ files })?.ui;
    const definitions = taskDefinitions({ content });
    const i18n = content && readPluginCatalogs(JSON.parse(content));
    return { ...input, id, name: info.displayName ?? id, version: info.version ?? 'Unversioned', digest: info.archiveDigest, files: reviewFiles(files),
      mcpServers: readAgentPackageServers({ files, id }, { namespace: input.namespace }), definitions, contributions: { ui }, uiFiles: hashUiFiles(files, ui), i18n: i18n || undefined };
  }
  const { id, name, version, digest } = await regular.preview({ bytes: input.bytes });
  return { ...input, id: parseInstallId(id), name, version, digest, mcpServers: [], definitions: [] };
}

async function savePackage({ agent, regular, draft }: Installers & { draft: Draft }): Promise<Package> {
  const { bytes, id, family, version, name, digest } = draft;
  if (family === 'agent') {
    const result = await agent.load({ bytes, bundled: draft.bundledArchive === true, previewOnly: false });
    const { packageRoot: root, files, skills } = result;
    return { root, id, name, version, family, digest, description: result.summary ?? result.description ?? '',
      files, contributions: draft.contributions, uiFiles: draft.uiFiles, i18n: draft.i18n, skills: skills.map(({ name, skillPath }) => ({ name, file: skillPath })), mcpServers: draft.mcpServers };
  }
  await regular.install({ bytes, digest });
  const root = regular.location({ id, version });
  const snapshot = await snapshotSitePluginPackage({ sourceDir: root });
  const ui = readPluginContributions({ files: snapshot }, 'regular')?.ui;
  const raw = readText(root, 'jini.plugin.json');
  return { root, id, name, version, family, digest, description: '', files: [...snapshot.keys()], skills: [], mcpServers: [],
    contributions: { ui }, uiFiles: hashUiFiles(snapshot, ui), i18n: raw ? readPluginCatalogs(JSON.parse(raw)) : undefined };
}

function validateReplacement({ draft, installed }: { draft: Draft; installed: PluginRecord | undefined }) {
  if (!installed) return;
  if (installed.family !== draft.family) throw new CommandRefusal('INPUT', 'A different plugin family already uses this ID.');
  const plan = planAgentPluginUpdate({
    installed: { pluginId: installed.id, version: installed.version, archiveDigest: installed.digest ?? path.basename(installed.root) },
    candidate: { pluginId: draft.id, version: draft.version, archiveDigest: draft.digest },
  });
  if (plan.action === 'none') throw new CommandRefusal('INPUT', 'This package revision is already installed.');
  if (plan.action === 'downgrade-refused') throw new CommandRefusal('INPUT', 'Choose a package at least as recent as the installed version.');
  if (draft.family === 'regular' && installed.version === draft.version) throw new CommandRefusal('INPUT', 'App plugin updates require a new version.');
}

function bindImportedInstall({ registry, agent, regular, taskData, exclusive }: Ports) {
  return ({ sourceDir, imported }: { sourceDir: string; imported: ImportedSkill }) => exclusive({ work: async () => {
    const { bytes } = await agent.pack({ sourceDir }, { allowPaths: ['plugin.json', 'skills', 'LICENSE', 'SKILL-LICENSE'] });
    const draft = await previewPackage({ agent, regular, input: { family: 'agent', bytes, bundledArchive: true } });
    if (registry.reserved(draft)) throw new CommandRefusal('INPUT', 'This plugin ID is in Trash or awaiting file cleanup.');
    const installed = registry.get(draft);
    if (installed) {
      if (installed.importedSkill?.source !== imported.source || installed.importedSkill.name !== imported.name) {
        throw new CommandRefusal('INPUT', 'A different plugin already uses this skill package ID.');
      }
      return { id: installed.id };
    }
    const record = await savePackage({ agent, regular, draft });
    taskData.publish({ record: { ...record, importedSkill: imported }, definitions: [] });
    registry.toggle({ id: record.id, enabled: imported.capabilities.length === 0 });
    return { id: record.id };
  } });
}

export function bindPackageInstall({ registry, agent, regular, taskData, bundledDir, exclusive }: Ports, { newId = randomUUID } = {}) {
  let selected: (Draft & { token: string; currentRoot: string | undefined }) | undefined;
  const preview = ({ input }: { input: () => CatalogUpload | Promise<CatalogUpload> }) => exclusive({ work: async () => {
    selected = undefined;
    const draft = await previewPackage({ agent, regular, input: await input() });
    if (registry.reserved({ id: draft.id })) throw new CommandRefusal('INPUT', 'This plugin ID is in Trash or awaiting file cleanup. Restore it or finish deleting it first.');
    const installed = registry.get({ id: draft.id });
    validateReplacement({ draft, installed });
    const { id, name, version, family } = draft;
    const token = newId();
    selected = { ...draft, currentRoot: installed?.root, token };
    return { id, name, version, family, digest: draft.digest, token, update: Boolean(installed), i18n: draft.i18n, files: draft.files ?? [] };
  } });
  return {
    installImported: bindImportedInstall({ registry, agent, regular, taskData, bundledDir, exclusive }),
    preview: (input: PackageUpload) => preview({ input: () => input }),
    previewBundled: ({ id }: { id: string }) => preview({ input: async () => {
      const source = catalogSources(bundledDir).get(id);
      if (!source) throw new CommandRefusal('UNAVAILABLE', 'This catalog plugin is unavailable.');
      const { bytes } = await agent.pack({ sourceDir: source.root }, { excludeNames: ['__tests__', 'node_modules', '.DS_Store'] });
      return { family: 'agent', bytes, bundledArchive: true, namespace: source.namespace };
    } }),
    installDetails: ({ token }: { token: string }) => {
      if (!selected || selected.token !== token) throw new CommandRefusal(CHANGED, 'Choose and preview the package again.');
      const { id, name, version, family, digest, currentRoot } = selected;
      const installed = registry.get({ id });
      return { id, name, version, family, digest, token, revision: JSON.stringify([currentRoot, installed?.root, installed?.digest, installed?.enabled]) };
    },
    install: ({ token }: { token: string }) => exclusive({ work: async () => {
      const draft = selected;
      if (!draft || draft.token !== token) throw new CommandRefusal(CHANGED, 'Choose and preview the package again.');
      if (registry.reserved({ id: draft.id })) throw new CommandRefusal('INPUT', 'This plugin ID is in Trash or awaiting file cleanup.');
      if (registry.get({ id: draft.id })?.root !== draft.currentRoot) throw new CommandRefusal(CHANGED, 'The package changed. Preview it again.');
      const record = await savePackage({ agent, regular, draft });
      taskData.publish({ record, definitions: draft.definitions });
      selected = undefined;
      return { id: record.id, updated: Boolean(draft.currentRoot) };
    } }),
  };
}
