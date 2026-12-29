import { readRoute, subscribeRoute } from '@difm/contracts/route-location';
import { currentRouteHash } from '../shared/route-address.ts';
import {
  assistantContext, contextEntity, dashboardPage, dashboardSummary, folderTreeLayout, libraryFilters,
  navigationLayout, pageContextSnapshot, readWorkspaceContext,
  type AssistantContext, type ContextEntity, type PageContextSnapshot, type ViewerContext,
} from '@difm/contracts';
import {
  pageContextAttributes as attributes, pageEntity, pageFolderTree, pageTab,
} from '../shared/page-context-marks.ts';

// Files and Tasks may produce page marks without knowing how the shell captures the DOM.
export const pageContextMarks = { entity: pageEntity, folderTree: pageFolderTree, tab: pageTab };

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

function selectedEntityElement(root: ParentNode) {
  const selections = [...root.querySelectorAll(`[${attributes.selected}]`)].reverse();
  return selections.find((element) => element.getAttribute(attributes.entity)?.startsWith('{"kind":"pdf-field",'))
    ?? selections[0];
}

function visibleEntity(target: Element, selected: Element | undefined) {
  if (target !== selected && !inViewport(target)) return;
  return contextEntity.safeParse(JSON.parse(target.getAttribute(attributes.entity) ?? 'null')).data;
}

function readEntities(root: ParentNode) {
  const entities: ContextEntity[] = [];
  const seen = new Set<string>();
  const selected = selectedEntityElement(root);
  const targets = root.querySelectorAll(`[${attributes.entity}]`);
  for (const target of selected ? [selected, ...targets] : targets) {
    const entity = visibleEntity(target, selected);
    if (!entity) continue;
    const key = JSON.stringify([entity.kind, entity.id, entity.node]);
    if (seen.has(key)) continue;
    seen.add(key);
    entities.push(entity);
    if (entities.length === 30) break;
  }
  return { visibleEntities: entities, selection: selected && entities[0] };
}

function routeForHash(hash: string) {
  const [path, raw] = hash.replace(/^#?\/?/u, '').split('?', 2);
  const query = new URLSearchParams(raw);
  const params = new URLSearchParams();
  for (const key of ['id', 'task', 'phoneRun', 'view', 'chart', 'run', 'date', 'event', 'tab', 'type', 'status', 'layout', 'panel', 'sticky', 'offset', 'queue', 'folder', 'item']) {
    const value = query.get(key);
    if (value && /^[\w:-]{1,80}$/u.test(value)) params.set(key, value);
  }
  const search = params.toString().replaceAll('%3A', ':');
  return '/' + (path || 'chat') + (search ? '?' + search : '');
}

function readDashboard(root: ParentNode) {
  const summary = root.querySelector(`[${attributes.dashboard}]`)?.getAttribute(attributes.dashboard);
  return dashboardSummary.safeParse(JSON.parse(summary ?? 'null')).data;
}

function readFileLayout(root: ParentNode) {
  const nav = document.querySelector(`[${attributes.navigation}]`)?.getAttribute(attributes.navigation);
  const navigation = navigationLayout.safeParse(JSON.parse(nav ?? 'null')).data;
  const workspace = root.querySelector(`[${attributes.folderTree}]`);
  if (!workspace) return { navigation };
  const tree = workspace.querySelector('[data-folder-tree]');
  const divider = workspace.querySelector('[data-folder-tree-resize]');
  const visibleWidth = Math.round(tree?.getBoundingClientRect().width ?? 0) || null;
  const folderTree = folderTreeLayout.safeParse({
    preferredWidth: Number(workspace.getAttribute(attributes.folderTree)), visibleWidth,
    resizable: divider?.checkVisibility() ?? false,
  }).data;
  return { navigation, folderTree };
}

function readActiveTab(root: ParentNode, workspace: ReturnType<typeof readWorkspaceContext>) {
  const tab = [...root.querySelectorAll(`[${attributes.tab}]`)].find(inViewport)?.getAttribute(attributes.tab);
  return tab ?? (workspace?.recordId ? undefined : workspace?.taskPanel) ?? workspace?.section ?? null;
}

function captureWorkspace(assistant: AssistantContext, hash: string, root: ParentNode, viewer?: ViewerContext) {
  const route = routeForHash(hash);
  const workspace = readWorkspaceContext(hash, viewer);
  const filters = [...root.querySelectorAll(`[${attributes.filters}]`)].find(inViewport)?.getAttribute(attributes.filters);
  return pageContextSnapshot.parse({
    route, tab: readActiveTab(root, workspace), workspace, assistant: assistantContext.safeParse(assistant).data,
    ...readEntities(root), ...readFileLayout(root), libraryFilters: libraryFilters.safeParse(JSON.parse(filters ?? 'null')).data,
    dashboard: workspace?.page === dashboardPage ? readDashboard(root) : undefined,
  });
}

let previousWorkspace: PageContextSnapshot | undefined;

export function rememberWorkspaceBeforeChat(assistantAt: (hash: string) => AssistantContext) {
  let last = readRoute();
  // Runs inside the navigation, so the previous page is still on screen.
  return subscribeRoute(() => {
    const previous = last;
    last = readRoute();
    const next = routeForHash(last);
    const page = readWorkspaceContext(routeForHash(previous))?.page;
    if (!next.startsWith('/chat?') && next !== '/chat') return;
    if (!page || page === 'chat') return;
    const root = document.querySelector('.difm-main[data-chat-page="false"] .difm-page-content');
    previousWorkspace = captureWorkspace(assistantAt(previous), previous, root ?? document.createDocumentFragment());
  });
}

export function capturePageContext(assistant: AssistantContext, viewer?: ViewerContext): PageContextSnapshot {
  const root = document.querySelector('.difm-page-content') ?? document;
  const current = captureWorkspace(assistant, currentRouteHash(), root, viewer);
  if (current.workspace?.page !== 'chat' || !previousWorkspace) return current;
  return { ...current, previousWorkspace };
}
