import { taskPriority } from '../../features/first-call/contracts/index.ts';
import type { PluginCatalogs } from '../../contracts/plugin-i18n.ts';
import type { DatabaseSync } from 'node:sqlite';
import { taskTypeDefinition, todoTypeId, type ListedTaskType, type Task, type TaskType, type TaskTypeDefinition } from '../../contracts/tasks.ts';

type Row = { pluginId: string; definition: string };
type PluginState = (input: { id: string }) => { enabled: boolean; digest?: string; taskTypeIds?: readonly string[]; i18n?: PluginCatalogs } | undefined;

function decodeType({ row }: { row: Row }): TaskType {
  return { ...taskTypeDefinition.parse(JSON.parse(row.definition)), pluginId: row.pluginId };
}

function validatePriority(value?: string) {
  if (value && !taskPriority.safeParse(value).success) throw new Error('Priority must be low, normal, or high.');
}

export function validateFields({ type, fields }: { type: TaskTypeDefinition; fields: Task['fields'] }) {
  const known = new Set(type.fields.map(({ key }) => key));
  for (const key of Object.keys(fields)) {
    if (!known.has(key)) throw new Error(`Unknown field: ${key}. Valid fields for ${type.name}: ${[...known].join(', ') || 'none'}.`);
  }
  if (type.id === todoTypeId) validatePriority(fields.priority);
  for (const { key, label, required } of type.fields) {
    if (required && (!Object.hasOwn(fields, key) || !fields[key])) throw new Error(`${label} is required.`);
  }
}

function enabledFor({ state, typeId }: { state: ReturnType<PluginState>; typeId: string }) {
  return state?.enabled === true && state.taskTypeIds?.includes(typeId) === true;
}

export function createTaskTypes({ db, pluginState }: { db: DatabaseSync; pluginState: PluginState }) {
  const list = db.prepare('SELECT plugin_id AS pluginId, definition FROM task_types ORDER BY id');
  const select = db.prepare('SELECT plugin_id AS pluginId, definition FROM task_types WHERE id = ?');
  const selectFields = db.prepare('SELECT fields FROM tasks WHERE type_id = ?');
  const upsert = db.prepare(`INSERT INTO task_types (id, plugin_id, definition) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET definition = excluded.definition`);
  const get = ({ id }: { id: string }) => {
    const row = select.get(id) as Row | undefined;
    if (!row) throw new Error('This task type is unavailable.');
    return decodeType({ row });
  };
  return {
    get,
    requireEnabled: ({ id }: { id: string }) => {
      const type = get({ id });
      if (!enabledFor({ state: pluginState({ id: type.pluginId }), typeId: id })) throw new Error('Enable the task type’s plugin to use it.');
      return type;
    },
    list: (): ListedTaskType[] => (list.all() as Row[]).map((row) => {
      const state = pluginState({ id: row.pluginId });
      const type = decodeType({ row });
      return { ...type, i18n: state?.i18n, installed: state?.taskTypeIds?.includes(type.id) === true, enabled: enabledFor({ state, typeId: type.id }) };
    }),
    register: ({ pluginId, definitions }: { pluginId: string; definitions: readonly TaskTypeDefinition[] }) => {
      for (const definition of definitions) {
        const existing = select.get(definition.id) as Row | undefined;
        if (existing && existing.pluginId !== pluginId) throw new Error(`Task type ${definition.id} belongs to another plugin.`);
        for (const row of selectFields.iterate(definition.id)) {
          validateFields({ type: definition, fields: JSON.parse(String(row['fields'])) as Task['fields'] });
        }
        upsert.run(definition.id, pluginId, JSON.stringify(definition));
      }
    },
  };
}
