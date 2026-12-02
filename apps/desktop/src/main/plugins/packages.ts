import type { DatabaseSync } from 'node:sqlite';
import { bindPluginSearch } from './search-index.ts';
import { lstat } from 'node:fs/promises';
import { AgentPluginNotFoundError } from '@jini-ai/agent-plugins/lifecycle';
import { bindAgentPackages } from './agent-packages.ts';
import { seedBundledAgentCatalog } from './bundled-catalog.ts';
import { bindRegularPackages } from './regular-packages.ts';
import { bindPluginLayers, type createPluginLayers } from './layers.ts';
import { bindPackageInstall } from './package-install.ts';
import { readPackageFile } from './package-file.ts';
import { installedSkillKey } from './learned-skill-files.ts';
import type { SkillLearningStore } from './skill-learning-store.ts';
import type { PluginRecord, PluginRegistry } from './registry.ts';
import type { bindPluginTaskData } from './task-contributions.ts';

type Id = { id: string };
type Ports = { db: DatabaseSync; registry: PluginRegistry; userData: string; bundledDir: string;
  layers: ReturnType<typeof createPluginLayers>; taskData: ReturnType<typeof bindPluginTaskData>; skills?: SkillLearningStore };

function bindExclusivePackageOperation() {
  let busy = false;
  return async <T,>({ work }: { work: () => Promise<T> }) => {
    if (busy) throw new Error('A package operation is already in progress.');
    busy = true;
    try { return await work(); } finally { busy = false; }
  };
}

function bindReviewedFiles({ skills, base, get }: { skills?: SkillLearningStore; base: ReturnType<typeof bindPluginLayers>;
  get: (input: Id) => PluginRecord }) {
  const managed = (input: Id & { file: string }) => skills?.head(installedSkillKey(input));
  const active = (record: PluginRecord): PluginRecord => ({ ...record, skills: record.skills.filter(({ file }) => !managed({ id: record.id, file })?.archived) });
  const editable = (input: Id & { file: string }) => {
    if (managed(input)) throw new Error('Manage this versioned skill in Skills.');
  };
  return {
    active,
    effectiveFile: async (input: Id & { file: string; runId?: string }) => {
      const head = managed(input);
      if (head && !get(input).skills.some(({ file }) => file === input.file)) throw new Error('This skill is unavailable in the installed version.');
      if (head?.archived) throw new Error('This skill is archived.');
      const content = head && skills ? skills.read(head) : await base.effectiveFile(input);
      if (input.runId && skills) skills.usage.used({ key: installedSkillKey(input), runId: input.runId });
      return content;
    },
    saveImprovement: (input: Parameters<typeof base.saveImprovement>[0]) => { editable(input); return base.saveImprovement(input); },
    removeImprovement: (input: Parameters<typeof base.removeImprovement>[0]) => { editable(input); return base.removeImprovement(input); },
  };
}

export function createPluginPackages({ db, registry, userData, bundledDir, layers, taskData, skills }: Ports) {
  const agent = bindAgentPackages({ userData });
  const regular = bindRegularPackages({ userData });
  const exclusive = bindExclusivePackageOperation();
  const get = ({ id }: Id) => {
    const record = registry.get({ id });
    if (!record) throw new Error('This plugin is unavailable.');
    return record;
  };
  const base = bindPluginLayers({ layers, get, read: readPackageFile, data: taskData.data });
  const { active, ...reviewed } = bindReviewedFiles({ skills, base, get });
  return {
    catalog: bindPluginSearch({ db, registry, bundledDir }),
    ready: seedBundledAgentCatalog({ registry, agent, taskData, bundledDir, warn: ({ id }) => console.warn(`[difm] Could not seed bundled agent plugin ${id}.`) }),
    ...bindPackageInstall({ registry, agent, regular, taskData, bundledDir, exclusive }),
    ...base,
    ...reviewed,
    list: () => registry.list().map(active).map(({ root: _root, digest: _digest, mcpServers, ...record }) => ({
      ...record, mcpServers: mcpServers.map(({ managedStdio: _managed, ...server }) => server),
    })),
    listBundled: () => registry.list().filter(({ bundled }) => bundled),
    toggle: ({ id, enabled }: Id & { enabled: boolean }) => exclusive({ work: async () => {
      const record = get({ id });
      if (enabled && !(await lstat(record.root)).isDirectory()) throw new Error('The plugin folder is missing.');
      registry.toggle({ id, enabled });
    } }),
    remove: ({ id }: Id) => exclusive({ work: async () => {
      const record = get({ id });
      if (record.bundled) throw new Error('Use the switch to disable this bundled plugin.');
      registry.toggle({ id, enabled: false });
      try { await (record.family === 'agent' ? agent : regular).remove({ id }); }
      catch (error) { if (!(error instanceof AgentPluginNotFoundError)) throw error; }
      registry.remove({ id });
    } }),
    purge: ({ id }: Id) => exclusive({ work: async () => { get({ id }); taskData.purge({ id }); } }),
    file: ({ id, file }: Id & { file: string }) => readPackageFile({ record: get({ id }), file }),
    get: (input: Id) => active(get(input)),
    enabled: ({ id }: Id) => registry.get({ id })?.enabled === true,
  };
}

export type PluginPackages = ReturnType<typeof createPluginPackages>;
