import { assistantDashboardItem, readTaskLocation, type ContextEntity, type DashboardItem, type DashboardSummary, type PageContextSnapshot, type TrashItem } from '@difm/contracts';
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

function assistantDashboard(tasks: Tasks) {
  const item = (row: DashboardItem): DashboardItem => {
    if (row.kind === 'task') return { ...row, title: tasks.assistantTitle(row) };
    // A task notification has a fixed heading; its detail is the task title.
    const id = row.kind === 'notification' && row.detail ? readTaskLocation(row.href)?.id : undefined;
    return id ? { ...row, detail: tasks.assistantTitle({ id, title: row.detail! }) } : row;
  };
  const section = <S extends { items: DashboardItem[] }>(part: S): S => ({ ...part, items: part.items.map(item) });
  return ({ notifications, approvals, todos, calendar, inbox, ...rest }: DashboardSummary): DashboardSummary => ({ ...rest,
    approvals: { ...approvals, items: approvals.items.map(assistantDashboardItem) },
    notifications: section(notifications), calendar: section(calendar), inbox: section(inbox),
    todos: { overdue: section(todos.overdue), dueToday: section(todos.dueToday) } });
}

/** The page on screen as the assistant may see it. The window records it for the person, so titles from outside are in it. */
export function assistantPage(tasks: Tasks) {
  const dashboard = assistantDashboard(tasks);
  const entity = (item: ContextEntity): ContextEntity => item.kind === 'task' && item.title !== undefined
    ? { ...item, title: tasks.assistantTitle({ id: item.id, title: item.title }) } : item;
  const surface = <S extends Pick<PageContextSnapshot, 'visibleEntities' | 'selection' | 'dashboard'>>(page: S): S => ({ ...page,
    visibleEntities: page.visibleEntities.map(entity),
    ...(page.selection && { selection: entity(page.selection) }),
    ...(page.dashboard && { dashboard: dashboard(page.dashboard) }) });
  return (page: PageContextSnapshot): PageContextSnapshot => ({ ...surface(page),
    ...(page.previousWorkspace && { previousWorkspace: surface(page.previousWorkspace) }) });
}

/** A readable address repeats the title and reaches the assistant with every route, so outside text gets none. */
export function assistantSlugTitle(tasks: Tasks) {
  return (family: string, id: string, title: string | null) =>
    family === 'task' && title !== null && tasks.assistantTitle({ id, title }) !== title ? null : title;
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
