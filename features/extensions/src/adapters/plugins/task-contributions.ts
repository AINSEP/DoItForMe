import type { TaskTypeDefinition, TrashActor } from '@difm/contracts';
import type { PluginRecord, PluginRegistry } from './registry.ts';

type Ports = {
  publish: (update: () => void) => void;
  registerTypes: (input: { pluginId: string; definitions: TaskTypeDefinition[] }) => void;
  publishPlugin: PluginRegistry['publish'];
  types: () => { id: string; pluginId?: string; plural: string; installed: boolean }[];
  count: (typeId: string) => number;
  tasks: () => { id: string; pluginId?: string }[];
  assertDeletable: (id: string) => void;
  move: (kind: 'task' | 'pluginAnswer', ids: string[], actor: TrashActor) => unknown;
  answers: (id: string) => string[];
};

export function bindPluginTaskContributions(ports: Ports) {
  return {
    publish: ({ record, definitions, enabledOnInstall }: {
      record: Omit<PluginRecord, 'enabled'>; definitions: TaskTypeDefinition[]; enabledOnInstall?: boolean;
    }) => {
      ports.publish(() => {
        ports.registerTypes({ pluginId: record.id, definitions });
        ports.publishPlugin({ ...record, taskTypeIds: definitions.map(({ id }) => id) }, { enabledOnInstall });
      });
    },
    data: ({ id }: { id: string }) => ports.types().filter((type) => type.pluginId === id).map(({ id: typeId, plural, installed }) => ({
      typeId, label: plural, installed, count: ports.count(typeId),
    })),
    trash: ({ id }: { id: string }, actor: TrashActor) => {
      const records = ports.tasks().filter((task) => task.pluginId === id).map((task) => task.id);
      for (const task of records) ports.assertDeletable(task);
      ports.move('task', records, actor);
      ports.move('pluginAnswer', ports.answers(id), actor);
    },
  };
}
