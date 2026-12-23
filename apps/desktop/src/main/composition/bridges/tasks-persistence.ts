export type { TaskService } from '@difm/tasks/adapters';
import { createTaskService as createService } from '@difm/tasks/adapters';
import { initializeTrash, liveRecord, type TrashService } from './admin-storage.ts';

export function createTaskService(ports: Omit<Parameters<typeof createService>[0], 'liveTask'>, options?: Parameters<typeof createService>[1]) {
  initializeTrash(ports.db);
  return createService({ ...ports, liveTask: liveRecord('task', 'tasks.id'),
    purgedTask: "EXISTS (SELECT 1 FROM trash_audit WHERE record_id = dependency_id AND kind IN ('Task', 'To-do'))" }, options);
}

import { createActionReview as createReview } from '@difm/tasks/adapters';
export type { ActionReview } from '@difm/tasks/adapters';

export function createActionReview({ trash, ...ports }: Omit<Parameters<typeof createReview>[0], 'trash'> & { trash?: TrashService }) {
  return createReview({ ...ports, trash: trash && {
    live: liveRecord('actionItem', 'action_items.id'),
    dismiss: (id, actor) => { trash.move('actionItem', [id], actor); },
  } });
}

export { actionItemsSchemaV1, migrateActionItemKinds, desktopTaskState, todoDefinition, createReviewedAction,
  bindWeeklyTasks, bindTrackerImport, type TaskRunner, type ScheduledEngine } from '@difm/tasks/adapters';

export { desktopTaskPluginId, taskSystemPrompt, buildTaskPrompt, weeklyInput } from '@difm/tasks';
