import type { TaskLocation } from '../features/tasks-run/contracts/index.ts';
import { z } from 'zod';
import type { PluginCatalogs } from './plugin-i18n.ts';
import type { TrackerPreview, TrackerResult, TrackerSource } from './tracker.ts';
import type { TaskExecution, TaskExecutionInput } from './task-execution.ts';
import { pluginId } from './plugins.ts';
import type { TaskQuery } from '../features/page-check/contracts/index.ts';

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
export const stepState = z.enum(['todo', 'doing', 'waiting-on-you', 'done', 'failed']);
export const taskFields = z.record(pluginId, z.string().trim().max(4_000));
const label = z.string().trim().min(1).max(120);
const text = z.string().trim().min(1).max(16_000);
const url = z.url({ protocol: /^https?$/ }).max(4_000);

export const taskTypeDefinition = z.strictObject({
  id: pluginId, name: label, plural: label,
  fields: z.array(z.strictObject({ key: pluginId, label, required: z.boolean().optional(), multiline: z.boolean().optional() })).max(30),
  statuses: z.partialRecord(taskStatus, label).default({}),
  steps: z.array(z.strictObject({
    key: pluginId, label, humanOnly: z.boolean().optional(), requiredBeforeReady: z.boolean().optional(),
    draftKinds: z.array(label).min(1).max(30).optional(),
  })).max(30).default([]),
  humanStatuses: z.array(taskStatus).max(taskStatuses.length).default([]),
  artifacts: z.array(label).max(30).default([]),
  readOnlyExternalTools: z.boolean().default(false),
  rules: z.array(z.string().trim().min(1).max(400)).max(30).default([]),
}).refine(({ fields, steps }) => [fields, steps].every((entries) => new Set(entries.map(({ key }) => key)).size === entries.length),
  'Field and step keys must be unique.');
export type TaskTypeDefinition = z.infer<typeof taskTypeDefinition>;
export type TaskType = TaskTypeDefinition & { pluginId: string };
export type ListedTaskType = TaskType & { installed: boolean; enabled: boolean; trackerImport?: true; i18n?: PluginCatalogs };

export const taskIdInput = z.strictObject({ id: z.uuid() });
export const taskPriority = z.enum(['low', 'normal', 'high']);
const date = z.iso.date();
export const taskDue = z.union([
  date,
  z.enum(['today', 'tomorrow', 'this-week', 'next-week', 'next-7-days', 'overdue', 'none']),
  z.strictObject({ from: date, to: date }).refine(({ from, to }) => from <= to, 'Use a due date range in chronological order.'),
]);
export const taskSort = z.enum(['due', 'due-asc', 'due-desc', 'updated', 'title']);

export const taskListInput = z.strictObject({ typeId: pluginId.optional(), status: taskStatus.optional(), inbox: z.boolean().optional(),
  query: z.string().trim().max(120).optional(), due: taskDue.optional(), sort: taskSort.optional(), limit: z.number().int().min(1).max(500).optional(), offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
});
const taskValues = z.strictObject({
  title: label, status: taskStatus, fields: taskFields, sourceUrl: url.nullable(),
  reason: text.nullable(), evidence: text.nullable(),
});
export const taskCreateInput = taskValues.partial().required({ title: true }).extend({ typeId: pluginId.default(todoTypeId), due: z.iso.date().optional(), priority: taskPriority.optional() });
export const taskUpdateInput = taskValues.partial().extend(taskIdInput.shape);
export const stepInput = taskIdInput.extend({ key: pluginId, state: stepState, notes: text.nullable().optional(), retry: z.boolean().optional() });
export const draftInput = taskIdInput.extend({ kind: label, content: text, fileRef: text.optional() });
export const eventInput = taskIdInput.extend({ message: text, evidence: text.optional() });
export const referenceScope = z.strictObject({ typeId: pluginId });
const domain = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?)*$/).max(253);
export const siteInput = referenceScope.extend({ domain });
export const referenceWriteInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('answer'), typeId: pluginId.optional(), key: label, value: text }),
  z.strictObject({ kind: z.literal('site'), domain, value: text }),
  z.strictObject({ kind: z.literal('fact'), key: label, value: text, source: label }),
]);

export const taskRecord = taskValues.extend({ id: z.uuid(), typeId: pluginId, createdAt: z.string(), updatedAt: z.string() });
export type Task = z.infer<typeof taskRecord>;
export type TaskStep = { key: string; state: z.infer<typeof stepState>; attempt: number; notes: string | null };
export type TaskArtifact = { id: string; kind: string; state: 'draft' | 'approved'; content: string; fileRef: string | null; createdAt: string };
export type TaskEvent = { id: string; at: string; actor: 'user' | 'agent'; message: string; evidence: string | null };
export type TaskDetail = { task: Task; steps: TaskStep[]; artifacts: TaskArtifact[]; events: TaskEvent[]; execution?: TaskExecution };
export type ReferenceData = { answers: { key: string; answer: string; typeId: string | null }[];
  facts: { key: string; value: string; source: string }[];
  sites: { domain: string; notes: string; updatedAt: string }[] };

export const TASK_CHANNELS = {
  delete: 'difm:tasks:delete',
  list: 'difm:tasks:list', types: 'difm:tasks:types', detail: 'difm:tasks:detail',
  create: 'difm:tasks:create', update: 'difm:tasks:update', step: 'difm:tasks:step',
  approve: 'difm:tasks:approve', references: 'difm:tasks:references', saveReference: 'difm:tasks:save-reference',
  changed: 'difm:tasks:changed',
  previewTracker: 'difm:tasks:preview-tracker', confirmTracker: 'difm:tasks:confirm-tracker',
} as const;

export interface TasksBridge {
  open?: (input: TaskLocation) => Promise<{ href: string }>;
  remove?: (input: { id: string }) => Promise<void>;
  types: () => Promise<ListedTaskType[]>;
  list: (input: TaskQuery) => Promise<Task[]>;
  detail: (input: z.infer<typeof taskIdInput>) => Promise<TaskDetail>;
  create: (input: z.input<typeof taskCreateInput>) => Promise<Task>;
  update: (input: z.infer<typeof taskUpdateInput>) => Promise<Task>;
  step: (input: z.infer<typeof stepInput>) => Promise<TaskStep>;
  approve: (input: z.infer<typeof taskIdInput>) => Promise<void>;
  references: (input: { typeId?: string }) => Promise<ReferenceData>;
  saveReference: (input: z.infer<typeof referenceWriteInput>) => Promise<void>;
  previewTracker: (input: { typeId: string } & TrackerSource) => Promise<TrackerPreview>;
  confirmTracker: (input: { token: string }) => Promise<TrackerResult>;
  execute: (input: TaskExecutionInput) => Promise<void>;
  onChanged: (input: { listener: () => void }) => () => void;
}
