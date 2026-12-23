import type { TrashItem } from '@difm/contracts';
import type { DesktopNotification } from '@difm/contracts';
import type { CommandCaller } from '../../commands/service.ts';
import type { TaskService } from './tasks-persistence.ts';

type Tasks = Pick<TaskService, 'forAssistant' | 'assistantTitle'>;

/** A task notification's body is the task title. */
export function assistantNotifications(tasks: Tasks) {
  return <T extends Pick<DesktopNotification, 'body' | 'target'>>(event: T): T => event.target.kind === 'task'
    ? { ...event, body: tasks.assistantTitle({ id: event.target.id, title: event.body }) } : event;
}

export function assistantTrashItems(tasks: Tasks) {
  return (item: TrashItem): TrashItem => {
    if (item.kind !== 'Task' && item.kind !== 'To-do') return item;
    const seen = tasks.forAssistant({ id: item.recordId, title: item.title });
    // A readable slug repeats the title, so it goes with it.
    return seen.externalContent === undefined ? item : { ...item, ...seen, id: item.id, slug: null };
  };
}

type Entry = { source: string; taskId?: string; title: string };

function assistantEntries(tasks: Tasks, result: unknown) {
  if (!result || typeof result !== 'object' || !('entries' in result) || !Array.isArray(result.entries)) return result;
  return { ...result, entries: (result.entries as Entry[]).map((entry) => {
    if (entry.source !== 'task' || !entry.taskId) return entry;
    const { title, externalContent } = tasks.forAssistant({ id: entry.taskId, title: entry.title });
    // The quoted block also keeps the readable slug, which repeats the title, off this entry.
    return externalContent === undefined ? entry : { ...entry, title, externalContent };
  }) };
}

type Spec = { apply: (...args: never[]) => unknown };

/** The calendar plugin reads tasks without knowing who asks, so its results are projected as they leave. */
export function assistantCalendarCommand<D extends (spec: never) => unknown>(define: D, tasks: Tasks): D {
  return ((spec: Spec) => define({ ...spec, apply: async (...args: never[]) => {
    const [, caller] = args as unknown as [unknown, CommandCaller];
    const result = await spec.apply(...args);
    return caller.actor === 'agent' ? assistantEntries(tasks, result) : result;
  } } as never)) as unknown as D;
}
