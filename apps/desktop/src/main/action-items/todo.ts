import { taskTypeDefinition, todoTypeId, type Task } from '../../contracts/tasks.ts';
import { sourceReference, type ActionCandidate } from '../../contracts/notes.ts';
import type { TaskService } from '../tasks/service.ts';

export const desktopTaskPluginId = 'desktop-core';
export const desktopTaskState = { enabled: true, taskTypeIds: [todoTypeId] };

export const todoDefinition = taskTypeDefinition.parse({
  id: todoTypeId, name: 'To-do', plural: 'To-dos',
  fields: [
    { key: 'owner', label: 'Owner' }, { key: 'priority', label: 'Priority' }, { key: 'due-date', label: 'Due date' },
    { key: 'source-reference', label: 'Source' }, { key: 'source-location', label: 'Source location' },
    { key: 'source-quote', label: 'Source quote' },
  ],
  statuses: { new: 'To do' },
  rules: ['Use Action Items to queue document-derived tasks for approval.'],
});

export function createReviewedTodo({ tasks, item, record }: { tasks: TaskService; item: ActionCandidate; record: (input: { task: Task }) => void }) {
  const { title, owner, dueDate, source, location, quote } = item;
  return tasks.createReviewed({
    input: { title, typeId: todoTypeId, fields: {
      ...(owner ? { owner } : {}), ...(dueDate ? { 'due-date': dueDate } : {}),
      'source-reference': sourceReference(source), 'source-location': location, 'source-quote': quote,
    } },
    record,
  });
}
