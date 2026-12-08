import type { z } from 'zod';
import type { TrackerPreview, TrackerResult, TrackerSource } from './task-tracker.ts';
import type { TaskExecutionInput } from './task-execution.ts';
import type { ListedTaskType } from './tasks.ts';
import type { TaskLocation } from './task-location.ts';
import type { TaskQuery } from './task-query.ts';
import type { ReferenceData, Task, TaskDetail, TaskStep, referenceWriteInput, stepInput, taskCreateInput, taskIdInput, taskUpdateInput } from './task-records.ts';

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
