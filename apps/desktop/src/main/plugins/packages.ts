import { randomUUID } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { snapshotSitePluginPackage } from '@jini-ai/plugins/host/node';
import { pluginId, type InstalledPackage, type PackagePreview, type PackageUpload } from '../../contracts/plugins.ts';
import { bindAgentPackages, readAgentPackageServers } from './agent-packages.ts';
import { bindRegularPackages } from './regular-packages.ts';
import type { PluginRecord, PluginRegistry } from './registry.ts';

type Draft = PackageUpload & Omit<PackagePreview, 'token'> & { digest?: string; mcpServers: InstalledPackage['mcpServers'] };
type Package = Omit<PluginRecord, 'enabled'>;
type FileInput = { id: string; file: string };
type Agent = ReturnType<typeof bindAgentPackages>;
type Regular = ReturnType<typeof bindRegularPackages>;

async function previewPackage({ agent, regular, input }: { agent: Agent; regular: Regular; input: PackageUpload }): Promise<Draft> {
  if (input.family === 'agent') {
    const packageInfo = await agent.load({ bytes: input.bytes, previewOnly: true });
    const id = pluginId.parse(packageInfo.pluginId);
    return { ...input, id, name: packageInfo.displayName ?? id, version: packageInfo.version ?? 'Unversioned',
      mcpServers: await readAgentPackageServers({ bytes: input.bytes, id }) };
  }
  const { id, name, version, digest } = await regular.preview({ bytes: input.bytes });
  return { ...input, id: pluginId.parse(id), name, version, digest, mcpServers: [] };
}

async function savePackage({ agent, regular, draft }: { agent: Agent; regular: Regular; draft: Draft }): Promise<Package> {
  const { bytes, id, family, version, name, digest } = draft;
  if (family === 'agent') {
    const result = await agent.load({ bytes, previewOnly: false });
    const { packageRoot: root, files, skills } = result;
    return { root, id, name, version, family, description: result.summary ?? result.description ?? '',
      files, skills: skills.map(({ name, skillPath }) => ({ name, file: skillPath })), mcpServers: draft.mcpServers };
  }
  if (!digest) throw new Error('Preview the plugin before installing.');
  await regular.install({ bytes, digest });
  const root = regular.location({ id, version });
  const files = [...(await snapshotSitePluginPackage({ sourceDir: root })).keys()];
  return { root, id, name, version, family, description: '', files, skills: [], mcpServers: [] };
}

async function readPackageFile({ record, file }: { record: PluginRecord; file: string }) {
  if (!record.files.includes(file)) throw new Error('This file is unavailable in the installed package.');
  if (!(await lstat(record.root)).isDirectory()) throw new Error('The plugin folder is missing.');
  const root = await realpath(record.root);
  const target = await realpath(path.join(root, file));
  const relative = path.relative(root, target);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('This file is outside the installed package.');
  const info = await lstat(target);
  if (!info.isFile() || info.size > 256 * 1024) throw new Error('This file is too large to preview.');
  return readFile(target, 'utf8');
}

function bindPackageInstall({ registry, agent, regular }: { registry: PluginRegistry; agent: Agent; regular: Regular }, { newId = randomUUID } = {}) {
  let selected: (Draft & { token: string }) | undefined;
  let busy = false;
  const exclusive = async <T,>(work: () => Promise<T>) => {
    if (busy) throw new Error('A package operation is already in progress.');
    busy = true;
    try { return await work(); } finally { busy = false; }
  };
  return {
    preview: (input: PackageUpload) => exclusive(async () => {
      selected = undefined;
      const draft = await previewPackage({ agent, regular, input });
      if (registry.get({ id: draft.id })) throw new Error('A plugin with this ID is already installed.');
      const { id, name, version, family } = draft;
      const token = newId();
      selected = { ...draft, token };
      return { id, name, version, family, token };
    }),
    install: ({ token }: { token: string }) => exclusive(async () => {
      const draft = selected;
      if (!draft || draft.token !== token) throw new Error('Choose and preview the package again.');
      if (registry.get({ id: draft.id })) throw new Error('A plugin with this ID is already installed.');
      const record = await savePackage({ agent, regular, draft });
      registry.install(record);
      selected = undefined;
    }),
  };
}

export function createPluginPackages({ registry, userData }: { registry: PluginRegistry; userData: string }) {
  const agent = bindAgentPackages({ userData });
  const regular = bindRegularPackages({ userData });
  const get = ({ id }: { id: string }) => {
    const record = registry.get({ id });
    if (!record) throw new Error('This plugin is unavailable.');
    return record;
  };
  return {
    ...bindPackageInstall({ registry, agent, regular }),
    list: () => registry.list().map(({ root: _root, ...record }) => record),
    toggle: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const record = get({ id });
      if (enabled && !(await lstat(record.root)).isDirectory()) throw new Error('The plugin folder is missing.');
      registry.toggle({ id, enabled });
    },
    file: ({ id, file }: FileInput) => readPackageFile({ record: get({ id }), file }),
    get,
    enabled: ({ id }: { id: string }) => registry.get({ id })?.enabled === true,
  };
}

export type PluginPackages = ReturnType<typeof createPluginPackages>;
