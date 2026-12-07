import { z } from 'zod';
import type { TrackerPreview, TrackerResult, TrackerSource } from './tracker.ts';
import type { TaskExecution, TaskExecutionInput } from './task-execution.ts';
import { pluginId, taskStatus, todoTypeId, type ListedTaskType, type TaskLocation } from '@difm/contracts';
import type { TaskQuery } from '../features/page-check/contracts/index.ts';

export const stepState = z.enum(['todo', 'doing', 'waiting-on-you', 'done', 'failed']);
export const taskFields = z.record(pluginId, z.string().trim().max(4_000));
const label = z.string().trim().min(1).max(120);
const text = z.string().trim().min(1).max(16_000);
const url = z.url({ protocol: /^https?$/ }).max(4_000);

export const taskIdInput = z.strictObject({ id: z.uuid() });
export const taskPriority = z.enum(['low', 'normal', 'high']);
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

export { inboxStatuses, statusLabels, taskDue, taskListInput, taskSort, taskStatus, taskStatuses, taskTypeDefinition, todoTypeId, type ListedTaskType, type TaskStatus, type TaskType, type TaskTypeDefinition } from '@difm/contracts';

export { TASK_CHANNELS } from '@difm/contracts';
