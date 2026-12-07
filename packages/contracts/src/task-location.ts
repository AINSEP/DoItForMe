import { z } from 'zod';
import { taskListInput, taskStatus } from './tasks.ts';
import { pluginId } from './plugin-id.ts';
import { QueryParams } from './query-params.ts';

export const taskOpenInput = taskListInput.extend({
  id: z.uuid().optional(),
  layout: z.enum(['list', 'board']).optional(),
  typePage: z.boolean().optional(),
  panel: z.literal('references').optional(),
});
export type TaskLocation = z.infer<typeof taskOpenInput>;

const boardLayout = (inbox: boolean | undefined, layout: TaskLocation['layout']) => !inbox && layout === 'board' ? layout : undefined;

function offsetParam(offset: number | undefined, layout: TaskLocation['layout']) {
  return offset && layout !== 'board' ? String(offset) : undefined;
}

export function taskHash({ id, typeId, status, inbox, layout, typePage, panel, offset }: TaskLocation) {
  const scopedType = typePage && !inbox ? typeId : undefined;
  const route = inbox ? 'work-inbox' : scopedType ? 'tasks-' + scopedType : 'tasks';
  const board = boardLayout(inbox, layout);
  const values = { task: id, type: scopedType ? undefined : typeId, status,
    layout: board, panel: inbox || id ? undefined : panel, offset: offsetParam(offset, board) };
  const query = new QueryParams(Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return '#/' + route + (query ? '?' + query : '');
}

function taskLocationFromQuery(params: QueryParams, inbox: boolean) {
  const layout = params.get('layout') === 'board' && !inbox ? 'board' : 'list';
  return { status: taskStatus.safeParse(params.get('status')).data, layout,
    offset: layout === 'list' ? taskListInput.shape.offset.safeParse(Number(params.get('offset') ?? 0)).data || undefined : undefined,
    panel: !inbox && params.get('panel') === 'references' ? 'references' : undefined } as const;
}

export function readTaskLocation(hash: string): TaskLocation | undefined {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  const [route = '', record] = path.split('/', 2);
  const inbox = route === 'work-inbox';
  const typePage = route.startsWith('tasks-');
  if (!inbox && !typePage && route !== 'tasks') return;
  const params = new QueryParams(query);
  return {
    id: z.uuid().safeParse(params.get('task') ?? record).data,
    typeId: pluginId.safeParse(typePage ? route.slice(6) : params.get('type')).data,
    inbox, typePage, ...taskLocationFromQuery(params, inbox),
  };
}

export const taskOpenChannel = 'difm:tasks:open';
export const agentSelectionChanged = 'difm:chat:selection-changed';
