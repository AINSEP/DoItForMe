import { z } from 'zod';
import type { TaskExecution } from './task-execution.ts';
import { pluginId } from './plugin-id.ts';
import { browserAccessInput } from './browser-access.js';
import { maxTaskDependencies, taskStatus, todoTypeId } from './tasks.ts';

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
export const duplicateTaskDependencies = 'Remove duplicate prerequisite IDs.';
export const tooManyTaskDependencies = 'Choose at most 50 prerequisites.';
const dependencyIds = z.array(z.uuid()).max(maxTaskDependencies, tooManyTaskDependencies)
  .refine((ids) => new Set(ids).size === ids.length, duplicateTaskDependencies).optional();
export const taskDependency = z.strictObject({
  id: z.uuid(), title: z.string().nullable(), status: taskStatus.nullable(),
  unavailable: z.enum(['trash', 'removed', 'purged', 'unavailable']).optional(),
  externalContent: z.unknown().optional(),
});
export type TaskDependency = z.infer<typeof taskDependency>;
const taskFieldShortcuts = {
  due: z.iso.date().optional().describe('Date-only due date (YYYY-MM-DD). For a timestamp, use fields["due-date"].'),
  priority: taskPriority.optional().describe('To-do priority. Supply it here or in fields.priority.'),
};
export const taskCreateInput = taskValues.partial().required({ title: true }).extend({ typeId: pluginId.default(todoTypeId), ...taskFieldShortcuts, dependencyIds });
export const taskUpdateInput = taskValues.partial().extend({ ...taskIdInput.shape, ...taskFieldShortcuts, dependencyIds });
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

export const taskRecord = taskValues.extend({ browserAccess: browserAccessInput.optional(), waitsFor: z.array(taskDependency).optional(), externalContent: z.unknown().optional(), id: z.uuid(), typeId: pluginId, createdAt: z.string(), updatedAt: z.string() });
export type Task = z.infer<typeof taskRecord>;
export type TaskStep = { key: string; state: z.infer<typeof stepState>; attempt: number; notes: string | null };
export type TaskArtifact = { id: string; kind: string; state: 'draft' | 'approved'; content: string; fileRef: string | null; createdAt: string };
export type TaskActivity =
  | { kind: 'created'; to: z.infer<typeof taskStatus> }
  | { kind: 'status-changed'; from: z.infer<typeof taskStatus>; to: z.infer<typeof taskStatus> }
  | { kind: 'change-undone' | 'note' | 'system' }
  | { kind: 'step-changed'; step: string; state: z.infer<typeof stepState> }
  | { kind: 'draft-saved'; draftKind: string };
export type TaskEvent = { activity?: TaskActivity; id: string; at: string; actor: 'user' | 'agent'; message: string; evidence: string | null };
export type TaskDetail = { task: Task; steps: TaskStep[]; artifacts: TaskArtifact[]; events: TaskEvent[]; execution?: TaskExecution };
export type ReferenceData = { answers: { key: string; answer: string; typeId: string | null }[];
  facts: { key: string; value: string; source: string }[];
  sites: { domain: string; notes: string; updatedAt: string }[] };
