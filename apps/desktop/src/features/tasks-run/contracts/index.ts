import { z } from 'zod';
import { taskIdInput, taskListInput, taskStatus } from '../../../contracts/tasks.ts';
import { pluginId } from '../../../contracts/plugins.ts';

export { agentSelectionInput, taskRunInput, taskRunRefreshInput, taskRunReviewInput } from './execution.ts';

export const taskOpenInput = taskListInput.extend({
  id: z.uuid().optional(),
  layout: z.enum(['list', 'board']).optional(),
  typePage: z.boolean().optional(),
  panel: z.enum(['references', 'stickies']).optional(),
  stickyId: z.uuid().optional(),
});
export type TaskLocation = z.infer<typeof taskOpenInput>;

const boardLayout = (inbox: boolean | undefined, layout: TaskLocation['layout']) => !inbox && layout === 'board' ? layout : undefined;

function offsetParam(offset: number | undefined, layout: TaskLocation['layout']) {
  return offset && layout !== 'board' ? String(offset) : undefined;
}

function taskPanel({ panel, inbox, id, typePage }: TaskLocation) {
  if (inbox || id || (typePage && panel === 'stickies')) return;
  return panel;
}

export function taskHash({ id, typeId, status, inbox, layout, typePage, panel, offset, stickyId }: TaskLocation) {
  const scopedType = typePage && !inbox ? typeId : undefined;
  const route = inbox ? 'work-inbox' : scopedType ? 'tasks-' + scopedType : 'tasks';
  const board = boardLayout(inbox, layout);
  const visiblePanel = taskPanel({ panel, inbox, id, typePage: Boolean(scopedType) });
  const values = { task: id, type: scopedType ? undefined : typeId, status,
    layout: board, panel: visiblePanel, sticky: visiblePanel === 'stickies' ? stickyId : undefined, offset: offsetParam(offset, board) };
  const query = new URLSearchParams(Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return '#/' + route + (query ? '?' + query : '');
}

function taskLocationFromQuery(params: URLSearchParams, inbox: boolean, typePage: boolean) {
  const layout = params.get('layout') === 'board' && !inbox ? 'board' : 'list';
  const requested = taskOpenInput.shape.panel.safeParse(params.get('panel')).data;
  const panel = inbox || (requested === 'stickies' && typePage) ? undefined : requested;
  return { status: taskStatus.safeParse(params.get('status')).data, layout,
    offset: layout === 'list' ? taskListInput.shape.offset.safeParse(Number(params.get('offset') ?? 0)).data || undefined : undefined,
    panel, stickyId: panel === 'stickies' ? z.uuid().safeParse(params.get('sticky')).data : undefined } as const;
}

export function readTaskLocation(hash: string): TaskLocation | undefined {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  const [route = '', record] = path.split('/', 2);
  const inbox = route === 'work-inbox';
  const typePage = route.startsWith('tasks-');
  if (!inbox && !typePage && route !== 'tasks') return;
  const params = new URLSearchParams(query);
  return {
    id: z.uuid().safeParse(params.get('task') ?? record).data,
    typeId: pluginId.safeParse(typePage ? route.slice(6) : params.get('type')).data,
    inbox, typePage, ...taskLocationFromQuery(params, inbox, typePage),
  };
}

export const taskOpenChannel = 'difm:tasks:open';
export const agentSelectionChanged = 'difm:chat:selection-changed';
export const actionItemRoute = '#/action-items';
export const actionItemHref = (id: string) => `${actionItemRoute}?item=${id}`;

export const actionItemsQuery = z.strictObject({
  id: z.uuid().optional(),
  before: z.number().int().positive().optional(),
});
export const actionItemsDecision = z.strictObject({ id: z.uuid(), approve: z.boolean() });
export function actionItemsNeedsPlugin() {
  return { status: 'needs_plugin' as const, href: actionItemRoute,
    continuation: { command: 'plugin.enable' as const, input: { id: 'action-items' as const, enabled: true as const } } };
}
