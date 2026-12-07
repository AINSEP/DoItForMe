import {
  createPluginControlStore as bindControlStore, createPluginRegistry as bindRegistry, createPluginLayers as bindLayers,
  createPluginPackages as bindPackages, createExternalMcpStore as bindExternalStore, type ExtensionTrash,
} from '@difm/extensions/adapters';
import { initializeTrash, liveRecord, type TrashService } from '../../trash/service.ts';
import { registerSnapshotTable, registerTrashTable } from '../../trash/sql.ts';
import { resolveBundledUpstream } from '../../plugins/bundled-catalog.ts';
import { createAppValues } from '../../app-values.ts';

export * from '@difm/extensions/adapters';

const storage = { initialize: initializeTrash, live: liveRecord };
function bindTrash(trash: TrashService): ExtensionTrash {
  return {
    live: liveRecord, move: trash.move,
    registerTable: (...args) => registerTrashTable(trash, ...args),
    registerSnapshot: (...args) => registerSnapshotTable(trash, ...args),
  };
}

export function createPluginControlStore(input: Omit<Parameters<typeof bindControlStore>[0], 'trash'>) {
  return bindControlStore({ ...input, trash: storage });
}

export function createPluginRegistry(input: Omit<Parameters<typeof bindRegistry>[0], 'trash'>) {
  return bindRegistry({ ...input, trash: storage });
}

export function createPluginLayers({ trash, ...input }: Omit<Parameters<typeof bindLayers>[0], 'trash'> & { trash: TrashService }) {
  return bindLayers({ ...input, trash: bindTrash(trash) });
}

export function createPluginPackages({ trash, ...input }: Omit<Parameters<typeof bindPackages>[0], 'trash' | 'values' | 'resolveUpstream'> & { trash: TrashService }) {
  return bindPackages({ ...input, trash: bindTrash(trash), values: createAppValues(input), resolveUpstream: resolveBundledUpstream });
}

export function createExternalMcpStore({ trash, ...input }: Omit<Parameters<typeof bindExternalStore>[0], 'trash'> & { trash?: TrashService }) {
  return bindExternalStore({ ...input, trash: trash && bindTrash(trash) });
}
