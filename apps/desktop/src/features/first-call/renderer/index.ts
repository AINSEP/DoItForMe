import { contextEntity, libraryFilters, pageContextSnapshot, type ContextEntity, type LibraryFilters } from '../contracts/index.ts';
import type { AssistantContext } from '../../../contracts/assistant-context.ts';
import { readWorkspaceContext } from '../../../contracts/workspace-context.ts';

const attributes = {
  entity: 'data-difm-context-entity', selected: 'data-difm-context-selected',
  tab: 'data-difm-context-tab', filters: 'data-difm-context-filters',
} as const;

export function pageEntity(entity: ContextEntity, selected = false) {
  return { [attributes.entity]: JSON.stringify(entity), ...(selected ? { [attributes.selected]: '' } : {}) };
}

export const pageTab = (tab: string) => ({ [attributes.tab]: tab });
export const pageLibraryFilters = (filters: LibraryFilters) => ({ [attributes.filters]: JSON.stringify(filters) });

function inViewport(element: Element) {
  if (!element.checkVisibility({ visibilityProperty: true })) return false;
  const { left, right, top, bottom } = element.getBoundingClientRect();
  if (left >= innerWidth || right <= 0 || top >= innerHeight || bottom <= 0) return false;
  return insideScrollContainer(element, { left, right, top, bottom });
}

function insideScrollContainer(element: Element, bounds: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent);
    const rect = parent.getBoundingClientRect();
    if (overflowX !== 'visible' && (bounds.right <= rect.left || bounds.left >= rect.right)) return false;
    if (overflowY !== 'visible' && (bounds.bottom <= rect.top || bounds.top >= rect.bottom)) return false;
  }
  return true;
}

function readEntities() {
  const entities: ContextEntity[] = [];
  const seen = new Set<string>();
  const selections = [...document.querySelectorAll(`[${attributes.selected}]`)].reverse();
  const selected = selections.find((element) => element.getAttribute(attributes.entity)?.startsWith('{"kind":"pdf-field",') && inViewport(element))
    ?? selections.find(inViewport);
  const targets = document.querySelectorAll(`[${attributes.entity}]`);
  for (const target of selected ? [selected, ...targets] : targets) {
    if (!inViewport(target)) continue;
    const parsed = contextEntity.safeParse(JSON.parse(target.getAttribute(attributes.entity) ?? 'null'));
    if (!parsed.success) continue;
    const entity = parsed.data;
    const key = JSON.stringify([entity.kind, entity.id, entity.node]);
    if (seen.has(key)) continue;
    seen.add(key);
    entities.push(entity);
    if (entities.length === 30) break;
  }
  return { visibleEntities: entities, selection: selected && entities[0] };
}

function currentRoute() {
  const [path, raw] = location.hash.replace(/^#\/?/u, '').split('?', 2);
  const query = new URLSearchParams(raw);
  const params = new URLSearchParams();
  for (const key of ['id', 'task', 'phoneRun', 'view', 'chart', 'run', 'tab', 'type', 'status', 'layout', 'panel', 'offset', 'queue', 'item']) {
    const value = query.get(key);
    if (value && /^[\w-]{1,80}$/u.test(value)) params.set(key, value);
  }
  return '#/' + (path ?? '') + (params.size ? '?' + params.toString() : '');
}

export function capturePageContext(assistant: AssistantContext) {
  const route = currentRoute();
  const workspace = readWorkspaceContext(route);
  const tab = [...document.querySelectorAll(`[${attributes.tab}]`)].find(inViewport)?.getAttribute(attributes.tab);
  const filters = [...document.querySelectorAll(`[${attributes.filters}]`)].find(inViewport)?.getAttribute(attributes.filters);
  return pageContextSnapshot.parse({
    route, tab: tab ?? workspace?.section ?? null, workspace, assistant,
    ...readEntities(), libraryFilters: libraryFilters.safeParse(JSON.parse(filters ?? 'null')).data,
  });
}

export { PriorityField } from './PriorityField.tsx';
export { taskPageSize, TaskListPage } from './TaskListPage.tsx';

export { chatTableClass } from './chat-table.ts';
export { PriorityIndicator } from './PriorityIndicator.tsx';
