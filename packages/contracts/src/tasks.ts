import { z } from 'zod';
import { pluginId } from './plugin-id.ts';
import type { PluginCatalogs } from './plugin-i18n.ts';

export const todoTypeId = 'to-do';
export const taskStatuses = ['new', 'screening', 'skipped', 'drafting', 'waiting-on-you', 'in-progress',
  'ready-to-submit', 'submitted', 'follow-up', 'done'] as const;
export const taskStatus = z.enum(taskStatuses);
export type TaskStatus = z.infer<typeof taskStatus>;
export const statusLabels: Record<TaskStatus, string> = {
  new: 'New', screening: 'Screening', skipped: 'Skipped', drafting: 'Drafting', 'waiting-on-you': 'Waiting on you',
  'in-progress': 'In progress', 'ready-to-submit': 'Ready for you to submit', submitted: 'Submitted (confirmed)',
  'follow-up': 'Follow-up', done: 'Done',
};
export const inboxStatuses: readonly TaskStatus[] = ['waiting-on-you', 'ready-to-submit'];

const label = z.string().trim().min(1).max(120);
const date = z.iso.date();

// Older plugin manifests and saved task types can still contain the retired flag.
const withoutRetiredExternalToolFlag = (value: unknown) => {
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'readOnlyExternalTools')) return value;
  const { readOnlyExternalTools: _retired, ...definition } = value as Record<string, unknown>;
  return definition;
};

export const taskTypeDefinition = z.preprocess(withoutRetiredExternalToolFlag, z.strictObject({
  id: pluginId, name: label, plural: label,
  fields: z.array(z.strictObject({ key: pluginId, label, required: z.boolean().optional(), multiline: z.boolean().optional() })).max(30),
  statuses: z.partialRecord(taskStatus, label).default({}),
  steps: z.array(z.strictObject({
    key: pluginId, label, humanOnly: z.boolean().optional(), requiredBeforeReady: z.boolean().optional(),
    draftKinds: z.array(label).min(1).max(30).optional(),
  })).max(30).default([]),
  humanStatuses: z.array(taskStatus).max(taskStatuses.length).default([]),
  artifacts: z.array(label).max(30).default([]),
  rules: z.array(z.string().trim().min(1).max(400)).max(30).default([]),
}).refine(({ fields, steps }) => [fields, steps].every((entries) => new Set(entries.map(({ key }) => key)).size === entries.length),
  'Field and step keys must be unique.'));
export type TaskTypeDefinition = z.infer<typeof taskTypeDefinition>;
export type TaskType = TaskTypeDefinition & { pluginId: string };
export type ListedTaskType = TaskType & { installed: boolean; enabled: boolean; trackerImport?: true; i18n?: PluginCatalogs };

export const taskDue = z.union([
  date,
  z.enum(['today', 'tomorrow', 'this-week', 'next-week', 'next-7-days', 'overdue', 'none']),
  z.strictObject({ from: date, to: date }).refine(({ from, to }) => from <= to, 'Use a due date range in chronological order.'),
]);
export const taskSort = z.enum(['due', 'due-asc', 'due-desc', 'updated', 'title']);

export const maxTaskDependencies = 50;

export const taskListInput = z.strictObject({ excludeIds: z.array(z.uuid()).max(maxTaskDependencies + 1).optional(), typeId: pluginId.optional(), status: taskStatus.optional(), inbox: z.boolean().optional(),
  query: z.string().trim().max(120).optional(), due: taskDue.optional(), sort: taskSort.optional(), limit: z.number().int().min(1).max(500).optional(), offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
});
