import { z } from 'zod';
import { QueryParams } from './query-params.ts';
import { filesRoute, viewerContext, viewerRoute, type ViewerContext } from './files.ts';
import { readTaskLocation } from './task-location.ts';
import { taskStatus } from './tasks.ts';
import { workspaceTimeZone } from './task-query.ts';
import { deckIdFromHash } from './nav/slides.ts';
import { pluginId } from './plugin-id.ts';
import { connectorContentTabs, integrationContentTabs } from './nav/add-on-tabs.ts';

const pageNames = {
  chat: 'Chat', folders: 'Folders', library: 'Library', custom: 'Custom', 'office-docs': 'Docs', 'office-sheets': 'Sheets', pdfs: 'Office PDFs', plugin: 'Plugin page', notes: 'Notes', 'action-items': 'Action Items',
  dashboard: 'Dashboard', calendar: 'Calendar', schedules: 'Scheduled Jobs', memory: 'Memory', learning: 'Learning', tasks: 'All Tasks',
  'task-type': 'Task list',
  playground: 'Playground', slides: 'Office Slides', views: 'Views', view: 'Pinned View', plugins: 'Plugins',
  'agent-plugins': 'Agent Plugins', skills: 'Skills', connectors: 'Connectors', integrations: 'Integrations', settings: 'Settings', secrets: 'Secrets', activity: 'Activity', observability: 'Observability', trash: 'Trash',
} as const;

const packageSections = ['installed', 'downloaded', 'add', 'marketplace'] as const;
const pageSections: Partial<Record<keyof typeof pageNames, readonly string[]>> = {
  library: ['all', 'media', 'images', 'videos', 'documents'],
  plugins: packageSections, 'agent-plugins': packageSections,
  // 'add' is no longer a tab; it stays so an old address still validates and lands on Skills.
  skills: ['skills', 'add', 'import'],
  pdfs: ['list', 'add'],
  // 'viewer' is opened from a file tab; it is listed so the Folders context does not call it 'folders'.
  folders: ['folders', 'add', 'viewer'],
  'office-docs': ['all', 'recent', 'trash'], 'office-sheets': ['all', 'recent', 'trash'],
  memory: ['saved', 'candidates'],
  activity: ['attempts', 'gaps'],
  learning: ['needs-review', 'feed', 'tidy-up'],
  playground: ['canvas', 'manual', 'saved'],
  views: ['new', 'saved', 'samples'],
  schedules: ['history', 'settings', 'watches'],
  secrets: ['saved', 'passwords'],
  connectors: ['add', 'external-mcp', ...connectorContentTabs.map(({ id }) => id)],
  integrations: integrationContentTabs.map(({ id }) => id),
  // 'execution-byok' is the AI agent tab showing its BYOK side.
  settings: ['execution', 'execution-byok', 'action-modes', 'notifications', 'messaging', 'voice', 'local-access', 'privacy', 'language', 'interface', 'workspace', 'about'],
};

const pageId = z.enum(Object.keys(pageNames) as [keyof typeof pageNames, ...(keyof typeof pageNames)[]]);
const routes = new Map([['work-inbox', 'tasks'], ['files', 'folders'], ['sheets', 'library'], ['library-media', 'library'], ['library-documents', 'library']]);
/** The first segment of every page's address, old names included. */
export const appPageNames: readonly string[] = [...Object.keys(pageNames), ...routes.keys(), 'viewer'];
const uuid = z.uuid();

export const workspaceContext = z.strictObject({
  page: pageId, section: z.string().max(24).optional(), recordId: uuid.optional(), recordSlug: z.string().max(180).optional(), timeZone: workspaceTimeZone.optional(), taskTypeId: pluginId.optional(), viewer: viewerContext.optional(),
  taskStatus: taskStatus.optional(), taskOffset: z.number().int().nonnegative().optional(), taskLayout: z.enum(['list', 'board']).optional(), taskPanel: z.enum(['references', 'stickies']).optional(), stickyId: uuid.optional(),
  phoneRunId: uuid.optional(), inboxQueue: z.literal('phone').optional(), taskView: z.literal('needs-you').optional(),
}).refine(({ page, section }) => section === undefined || sectionsFor(page).includes(section));

export type WorkspaceContext = z.infer<typeof workspaceContext>;

export function sectionsFor(page: keyof typeof pageNames): readonly string[] {
  return pageSections[page] ?? [];
}

function taskContext(task: ReturnType<typeof readTaskLocation>, params: QueryParams): Partial<WorkspaceContext> {
  if (!task) return {};
  const phoneRunId = task.inbox ? uuid.safeParse(params.get('phoneRun')).data : undefined;
  const inboxQueue = task.inbox && params.get('queue') === 'phone' ? 'phone' : undefined;
  const taskView = task.inbox ? 'needs-you' as const : undefined;
  return { recordId: task.id, taskTypeId: task.typeId, taskStatus: task.status, taskOffset: task.offset, taskLayout: task.layout, taskPanel: task.panel, stickyId: task.stickyId, phoneRunId, inboxQueue, taskView };
}

export function legacySettingsRoute(hash: string) {
  const [route, query] = hash.replace(/^#?\/?/u, '').split('?', 2);
  if (route !== 'settings') return;
  const tab = new QueryParams(query).get('tab');
  if (tab === 'memory') return '/memory';
  if (tab === 'instructions') return '/settings?tab=execution';
}

export function readWorkspaceContext(hash: string, viewer?: ViewerContext): WorkspaceContext | undefined {
  const [path = '', query] = hash.replace(/^#?\/?/u, '').split('?', 2);
  const [route = '', record] = path.split('/', 2);
  const taskTypeId = route.startsWith('tasks-') ? pluginId.safeParse(route.slice(6)).data : undefined;
  const page = pageId.safeParse(taskTypeId ? 'task-type' : workspacePage(route));
  if (!page.success) return;
  const params = new QueryParams(query);
  const sections = sectionsFor(page.data);
  const tab = params.get('tab');
  const section = tab && sections.includes(tab) ? tab : defaultSection(route, sections);
  return { page: page.data, section, ...routeRecord(hash, route, record, params, viewer),
    viewer: viewer ?? initialViewer(hash), ...taskContext(readTaskLocation(hash), params) };
}

function routeRecord(hash: string, route: string, record: string | undefined, params: QueryParams, viewer?: ViewerContext) {
  const recordId = readRecordId(hash, route, record, params) ?? (route === 'slides' ? viewer?.active?.id : undefined);
  const address = deckIdFromHash(hash);
  const recordSlug = address && !uuid.safeParse(address).success ? address : undefined;
  return { recordId, ...(recordSlug && { recordSlug }) };
}

function initialViewer(hash: string): ViewerContext | undefined {
  const place = filesRoute(hash);
  return place && { folderId: place.folder };
}

function readRecordId(hash: string, route: string, record: string | undefined, params: QueryParams) {
  return viewerRoute(hash)?.id ?? uuid.safeParse(recordFor(route, record, params)).data;
}

function workspacePage(route: string) {
  if (!route) return 'chat';
  return route.startsWith('view-') ? 'view' : routes.get(route) ?? route;
}

function defaultSection(route: string, sections: readonly string[]) {
  if (route === 'library-media') return 'media';
  return route === 'sheets' || route === 'library-documents' ? 'documents' : sections[0];
}

const recordRoutes = new Set(['slides', 'notes', 'library', 'pdfs']);
const recordQuery = new Map([
  ['views', 'view'], ['playground', 'chart'], ['office-docs', 'id'], ['office-sheets', 'id'], ['files', 'folder'], ['folders', 'folder'],
]);

function recordFor(route: string, record: string | undefined, query: QueryParams) {
  if (route.startsWith('view-')) return route.slice(5);
  const key = recordQuery.get(route);
  if (key) return query.get(key);
  if (route === 'action-items') return query.get('item');
  return recordRoutes.has(route) || routes.has(route) ? record : undefined;
}

export function describeWorkspace({ page, section, recordId, recordSlug, taskTypeId, viewer, ...task }: WorkspaceContext) {
  const location = section ? `${pageNames[page]} (section: ${section})` : pageNames[page];
  const files = page === 'folders' ? ' The Folders page shows filed items; use the files.* commands.' : '';
  const record = recordId ? ` ${page === 'folders' && !viewer?.active ? 'Open folder ID' : 'Open record ID'}: ${recordId}.` : '';
  return `Workspace page at the time this turn started: ${location}.${taskTypeId ? ` Task type ID: ${taskTypeId}.` : ''}${record}${recordSlug ? ` Open record slug: ${recordSlug}.` : ''}${files}${describeViewer(viewer)}${describeTaskDetails(task)}`;
}

function describeTaskDetails({ phoneRunId, taskStatus, taskLayout, taskPanel, stickyId, taskView }: Pick<WorkspaceContext, 'phoneRunId' | 'taskStatus' | 'taskLayout' | 'taskPanel' | 'stickyId' | 'taskView'>) {
  return (taskView ? ' Tab: Needs you (tasks waiting on the user or ready to submit; task.list with inbox true).' : '') + (phoneRunId ? ` Open phone run ID: ${phoneRunId}.` : '') +
    (taskStatus ? ` Task status filter: ${taskStatus}.` : '') + (taskLayout ? ` Task layout: ${taskLayout}.` : '') +
    (taskPanel ? ` Tasks panel: ${taskPanel}.` : '') + (stickyId ? ` Open sticky ID: ${stickyId}.` : '');
}

function describeViewer(viewer?: ViewerContext) {
  const active = viewer?.active;
  const current = active ? ` Active viewer file: ${JSON.stringify(active)}.` : '';
  if (!viewer) return current;
  return current + ` Current folder ID: ${viewer.folderId ?? 'root'}.`;
}
