import { registerTrashTable } from '../trash/sql.ts';
import type { TrashService } from '../trash/service.ts';
import type { TrashActor } from '../../contracts/trash.ts';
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
import type { PluginRegistry } from './registry.ts';
import type { bindPluginTaskData } from './task-contributions.ts';

type Id = { id: string };
type Ports = { db: DatabaseSync; trash: TrashService; changed: () => void; registry: PluginRegistry; userData: string; bundledDir: string;
  layers: ReturnType<typeof createPluginLayers>; taskData: ReturnType<typeof bindPluginTaskData> };

function bindExclusivePackageOperation() {
  let busy = false;
  return async <T,>({ work }: { work: () => Promise<T> }) => {
    if (busy) throw new Error('A package operation is already in progress.');
    busy = true;
    try { return await work(); } finally { busy = false; }
  };
}

export function createPluginPackages({ db, registry, userData, bundledDir, layers, taskData, trash, changed }: Ports) {
  const agent = bindAgentPackages({ userData });
  const regular = bindRegularPackages({ userData });
  const exclusive = bindExclusivePackageOperation();
  const cleanup = bindPackageTrash({ db, trash, changed, agent, regular, exclusive });
  const get = ({ id }: Id) => {
    const record = registry.get({ id });
    if (!record) throw new Error('This plugin is unavailable.');
    return record;
  };
  return {
    cleanup,
    catalog: bindPluginSearch({ db, registry, bundledDir }),
    ready: seedBundledAgentCatalog({ registry, agent, taskData, bundledDir, warn: ({ id }) => console.warn(`[difm] Could not seed bundled agent plugin ${id}.`) }),
    ...bindPackageInstall({ registry, agent, regular, taskData, bundledDir, exclusive }),
    ...bindPluginLayers({ layers, get, read: readPackageFile, data: taskData.data }),
    list: () => registry.list().map(({ root: _root, digest: _digest, mcpServers, ...record }) => ({
      ...record, mcpServers: mcpServers.map(({ managedStdio: _managed, ...server }) => server),
    })),
    listBundled: () => registry.list().filter(({ bundled }) => bundled),
    toggle: ({ id, enabled }: Id & { enabled: boolean }) => exclusive({ work: async () => {
      const record = get({ id });
      if (enabled && !(await lstat(record.root)).isDirectory()) throw new Error('The plugin folder is missing.');
      registry.toggle({ id, enabled });
    } }),
    remove: ({ id }: Id, actor: TrashActor) => exclusive({ work: async () => {
      if (get({ id }).bundled) throw new Error('Use the switch to disable this bundled plugin.');
      trash.move('plugin', [id], actor);
    } }),
    trashData: ({ id }: Id, actor: TrashActor) => exclusive({ work: async () => { get({ id }); taskData.trash({ id }, actor); } }),
    file: ({ id, file }: Id & { file: string }) => readPackageFile({ record: get({ id }), file }),
    get,
    enabled: ({ id }: Id) => registry.get({ id })?.enabled === true,
  };
}

function bindPackageTrash({ db, trash, changed, agent, regular, exclusive }: Pick<Ports, 'db' | 'trash' | 'changed'> & {
  agent: ReturnType<typeof bindAgentPackages>; regular: ReturnType<typeof bindRegularPackages>;
  exclusive: ReturnType<typeof bindExclusivePackageOperation>;
}) {
  const queue = db.prepare(`INSERT OR IGNORE INTO trash_plugin_cleanup
    SELECT id, json_extract(payload, '$.family') FROM plugin_installs WHERE id = ?`);
  const disable = db.prepare('UPDATE plugin_installs SET enabled = 0 WHERE id = ?');
  registerTrashTable(trash, 'plugin', db, 'plugin_installs', {
    title: "json_extract(payload, '$.name')", kind: "'Plugin package'", slug: 'id', changed,
    remove: (id) => { disable.run(id); }, beforePurge: (id) => { queue.run(id); },
  });
  const pending = db.prepare('SELECT id, family FROM trash_plugin_cleanup');
  const done = db.prepare('DELETE FROM trash_plugin_cleanup WHERE id = ?');
  return async (disconnect: (input: Id) => void) => {
    const work = pending.all() as (Id & { family: 'agent' | 'regular' })[];
    if (!work.length) return;
    await exclusive({ work: async () => {
      for (const item of work) {
        try { await (item.family === 'agent' ? agent : regular).remove(item); }
        catch (error) { if (!(error instanceof AgentPluginNotFoundError)) throw error; }
        disconnect(item);
        done.run(item.id);
      }
    } });
  };
}

export type PluginPackages = ReturnType<typeof createPluginPackages>;
