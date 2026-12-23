import type { ExtensionReporter } from '../../core/tool-failure.ts';
import { randomUUID } from 'node:crypto';
import type { GroupTrash } from '../skills/group-storage.ts';
import type { TrashService } from '../ports.ts';
import type { TrashActor } from '../../core/ports.ts';
import type { DatabaseSync } from 'node:sqlite';
import { bindSkillGroups } from '../skills/groups.ts';
import { checkSkill } from '../skills/compatibility.ts';
import type { SkillCapability } from '@difm/contracts';
import { bindPluginSearch } from './search-index.ts';
import { lstat } from 'node:fs/promises';
import { AgentPluginNotFoundError } from '@jini-ai/agent-plugins/lifecycle';
import { bindAgentPackages } from './agent-packages.ts';
import { seedBundledAgentCatalog } from './bundled-catalog.ts';
import { bindRegularPackages } from './regular-packages.ts';
import { bindPluginLayers, type createPluginLayers } from './layers.ts';
import { bindPackageInstall } from './package-install.ts';
import { readPackageFile } from './package-file.ts';
import { installedSkillKey } from '../../core/learned-skills.ts';
import type { SkillLearningStore } from './skill-learning-store.ts';
import type { PluginRecord, PluginRegistry } from './registry.ts';
import type { PluginTaskData } from '../plugin-task-port.ts';
import { sqliteTransaction } from '../sqlite.ts';

type Id = { id: string };
type AppValues = { read(input: { key: string }): unknown; set(input: { key: string; value: unknown }): void };
type Ports = { report?: ExtensionReporter; resolveUpstream: (id: string) => string; values: AppValues; db: DatabaseSync; trash: GroupTrash; changed: () => void; registry: PluginRegistry; userData: string; bundledDir: string;
  layers: ReturnType<typeof createPluginLayers>; taskData: PluginTaskData; skills?: SkillLearningStore; disabledPlugins?: readonly string[] };

function bindExclusivePackageOperation() {
  let busy = false;
  return async <T,>({ work }: { work: () => Promise<T> }) => {
    if (busy) throw new Error('A package operation is already in progress.');
    busy = true;
    try { return await work(); } finally { busy = false; }
  };
}

function bindImportedEnable({ get, registry, exclusive }: {
  get: (input: Id) => NonNullable<ReturnType<PluginRegistry['get']>>; registry: PluginRegistry;
  exclusive: ReturnType<typeof bindExclusivePackageOperation>;
}) {
  return ({ id, grants, revision }: Id & { grants: SkillCapability[]; revision: string | undefined }) => exclusive({ work: async () => {
    const { enabled: _enabled, ...record } = get({ id });
    const imported = record.importedSkill;
    if (!imported || record.digest !== revision) throw new Error('The import changed. Review it again.');
    if (new Set(grants).size !== imported.capabilities.length || grants.length !== imported.capabilities.length ||
      imported.capabilities.some((capability) => !grants.includes(capability))) throw new Error('Grant each capability required by this skill.');
    if (!(await lstat(record.root)).isDirectory()) throw new Error('The plugin folder is missing.');
    const status = checkSkill({ skill: { platforms: imported.platforms, prerequisites: imported.prerequisites, body: '' }, capabilities: grants, granted: true });
    if (status.status !== 'works') throw new Error(status.reasons.join(' '));
    registry.publish({ ...record, importedSkill: { ...imported, grants } });
    registry.toggle({ id, enabled: true });
  } });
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
    removeImprovement: (input: Parameters<typeof base.removeImprovement>[0], actor: Parameters<typeof base.removeImprovement>[1]) => {
      editable(input);
      return base.removeImprovement(input, actor);
    },
  };
}

function enableInstalledBundledPlugins({ db, registry, values }: Pick<Ports, 'db' | 'registry' | 'values'>) {
  const key = 'bundled-plugins-default-on-v1';
  if (values.read({ key }) === true) return;
  sqliteTransaction({ db, work: () => {
    if (values.read({ key }) === true) return;
    for (const { id, bundled, enabled } of registry.list()) {
      if (bundled && !enabled) registry.toggle({ id, enabled: true });
    }
    values.set({ key, value: true });
  } });
}

function togglePackage({ id, enabled, get, registry, exclusive }: Id & {
  enabled: boolean; get: (input: Id) => PluginRecord; registry: PluginRegistry; exclusive: ReturnType<typeof bindExclusivePackageOperation>;
}) {
  return exclusive({ work: async () => {
    const record = get({ id });
    if (enabled && !record.enabled && record.importedSkill?.capabilities.length) throw new Error('Enable this imported skill on the Skills page to review its access.');
    if (enabled && !(await lstat(record.root)).isDirectory()) throw new Error('The plugin folder is missing.');
    if (!enabled && record.importedSkill?.grants.length) {
      const { enabled: _enabled, ...stored } = record;
      registry.publish({ ...stored, importedSkill: { ...record.importedSkill, grants: [] } });
    }
    registry.toggle({ id, enabled });
  } });
}

function initializePackages({ db, values, registry, agent, taskData, bundledDir, disabledPlugins, resolveUpstream, report }: Pick<Ports, 'db' | 'registry' | 'taskData' | 'bundledDir' | 'values' | 'resolveUpstream' | 'report'> & {
  agent: ReturnType<typeof bindAgentPackages>; disabledPlugins: readonly string[];
}) {
  return seedBundledAgentCatalog({ registry, agent, taskData, bundledDir, resolveUpstream, warn: ({ error }) => report?.({ operation: 'extensions.packages.seed', error }) })
    .then(() => {
      enableInstalledBundledPlugins({ db, registry, values });
      for (const id of disabledPlugins) if (registry.get({ id })?.enabled) registry.toggle({ id, enabled: false });
    });
}

export function createPluginPackages({ db, report, resolveUpstream, values, registry, userData, bundledDir, layers, taskData, skills, trash, changed, disabledPlugins = [] }: Ports) {
  const agent = bindAgentPackages({ userData });
  const regular = bindRegularPackages({ userData });
  const exclusive = bindExclusivePackageOperation();
  const cleanup = bindPackageTrash({ db, trash, changed, agent, regular, exclusive });
  const get = ({ id }: Id) => {
    const record = registry.get({ id });
    if (!record) throw new Error('This plugin is unavailable.');
    return record;
  };
  const base = bindPluginLayers({ layers, get, read: readPackageFile, data: taskData.data });
  const { active, ...reviewed } = bindReviewedFiles({ skills, base, get });
  return {
    cleanup: cleanup.pending,
    remove: cleanup.remove,
    report,
    catalog: bindPluginSearch({ db, registry, bundledDir }),
    rankAgentPlugins: agent.rank,
    skillGroups: bindSkillGroups({ db, trash, now: Date.now, newId: randomUUID, skills, changed, report, records: registry.list, effectiveFile: reviewed.effectiveFile }),
    listRecords: () => registry.list().map(active),
    ready: initializePackages({ db, values, registry, agent, taskData, bundledDir, disabledPlugins, resolveUpstream, report }),
    ...bindPackageInstall({ registry, agent, regular, taskData, bundledDir, exclusive }),
    ...base,
    ...reviewed,
    bundledDir,
    list: () => registry.list().map(active).map(({ root: _root, digest: _digest, importedSkill: _imported, mcpServers, uiFiles: _uiFiles, reviewedPages: _reviewedPages, ...record }) => ({
      ...record, mcpServers: mcpServers.map(({ managedStdio: _managed, ...server }) => server),
    })),
    listBundled: () => registry.list().filter(({ bundled }) => bundled),
    toggle: async ({ id, enabled }: Id & { enabled: boolean }) => {
      if (enabled && disabledPlugins.includes(id)) throw new Error('This plugin is disabled by the host.');
      return togglePackage({ id, enabled, get, registry, exclusive });
    },
    enableImported: bindImportedEnable({ get, registry, exclusive }),
    trashData: ({ id }: Id, actor: TrashActor) => exclusive({ work: async () => { get({ id }); taskData.trash({ id }, actor); } }),
    file: ({ id, file }: Id & { file: string }) => readPackageFile({ record: get({ id }), file }),
    get: (input: Id) => active(get(input)),
    find: registry.get,
    enablementRevision: registry.enablementRevision,
    enabled: ({ id }: Id) => registry.get({ id })?.enabled === true,
  };
}

function bindPackageTrash({ db, trash, changed, agent, regular, exclusive }: Pick<Ports, 'db' | 'changed'> & { trash: TrashService;
  agent: ReturnType<typeof bindAgentPackages>; regular: ReturnType<typeof bindRegularPackages>;
  exclusive: ReturnType<typeof bindExclusivePackageOperation>;
}) {
  const queue = db.prepare(`INSERT OR IGNORE INTO trash_plugin_cleanup
    SELECT id, json_extract(payload, '$.family') FROM plugin_installs WHERE id = ?`);
  const disable = db.prepare('UPDATE plugin_installs SET enabled = 0 WHERE id = ?');
  trash.registerTable('plugin', db, 'plugin_installs', {
    title: "json_extract(payload, '$.name')", kind: "'Plugin package'", slug: 'id', changed,
    remove: (id) => { disable.run(id); }, beforePurge: (id) => { queue.run(id); },
  });
  const pending = db.prepare('SELECT id, family FROM trash_plugin_cleanup');
  const queued = db.prepare('SELECT id, family FROM trash_plugin_cleanup WHERE id = ?');
  const uninstall = db.prepare(`DELETE FROM plugin_installs WHERE id = ? AND ${trash.live('plugin', 'plugin_installs.id')} RETURNING payload`);
  const done = db.prepare('DELETE FROM trash_plugin_cleanup WHERE id = ?');
  type Job = Id & { family: 'agent' | 'regular' };
  type Disconnect = (input: Id) => void;
  const finish = async (item: Job, disconnect: Disconnect) => {
    disconnect(item);
    try { await (item.family === 'agent' ? agent : regular).remove(item); }
    catch (error) { if (!(error instanceof AgentPluginNotFoundError)) throw error; }
    done.run(item.id);
  };
  const enqueue = ({ id }: Id) => sqliteTransaction({ db, work: () => {
    const job = queued.get(id) as Job | undefined;
    if (job) return job;
    queue.run(id);
    const row = uninstall.get(id) as { payload: string } | undefined;
    if (!row) throw new Error('This plugin is unavailable.');
    if ((JSON.parse(row.payload) as PluginRecord).bundled) throw new Error('Use the switch to disable this bundled plugin.');
    return queued.get(id) as Job;
  } });
  return {
    pending: async (disconnect: Disconnect) => {
      const jobs = pending.all() as Job[];
      if (!jobs.length) return;
      await exclusive({ work: async () => {
        for (const job of jobs) await finish(job, disconnect);
      } });
    },
    remove: (input: Id, disconnect: Disconnect) => exclusive({ work: () => finish(enqueue(input), disconnect) }),
  };
}

export type PluginPackages = ReturnType<typeof createPluginPackages>;
