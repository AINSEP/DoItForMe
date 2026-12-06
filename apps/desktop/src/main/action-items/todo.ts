import { taskTypeDefinition, todoTypeId, type Task } from '../../contracts/tasks.ts';
import { sourceReference, type ActionCandidate } from '../../contracts/notes.ts';
import type { TaskService } from '../tasks/service.ts';

export const desktopTaskPluginId = 'desktop-core';
export const desktopTaskState = { enabled: true, taskTypeIds: [todoTypeId] };

export const todoDefinition = taskTypeDefinition.parse({
  id: todoTypeId, name: 'To-do', plural: 'To-dos',
  fields: [
    { key: 'notes', label: 'Notes', multiline: true }, { key: 'owner', label: 'Owner' }, { key: 'priority', label: 'Priority' }, { key: 'due-date', label: 'Due date' },
    { key: 'source-reference', label: 'Source' }, { key: 'source-location', label: 'Source location' },
    { key: 'source-quote', label: 'Source quote' },
  ],
  statuses: { new: 'To do' },
  rules: ['Use Action Items to queue document-derived tasks for approval.'],
});

export function createReviewedAction({ tasks, item, record }: { tasks: TaskService; item: ActionCandidate; record: (input: { task: Task }) => void }) {
  const { kind, title, owner, dueDate, source, sourceTitle, location, quote } = item;
  const decision = kind === 'meeting-decision';
  const fields: Record<string, string> = decision ? { meeting: sourceTitle } : {
    ...(owner ? { owner } : {}), ...(dueDate ? { 'due-date': dueDate } : {}),
  };
  return tasks.createReviewed({
    input: { title, typeId: decision ? kind : todoTypeId, fields: {
      ...fields,
      'source-reference': sourceReference(source), 'source-location': location, 'source-quote': quote,
    } },
    record,
  });
}
