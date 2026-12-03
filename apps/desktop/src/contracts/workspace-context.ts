import { z } from 'zod';
import { readTaskLocation } from '../features/tasks-run/contracts/index.ts';
import { taskStatus } from './tasks.ts';
import { pluginId } from './plugins.ts';

const pageNames = {
  chat: 'Chat', 'work-inbox': 'Inbox', library: 'Library', custom: 'Custom', 'office-docs': 'Docs', 'office-sheets': 'Sheets', pdfs: 'Office PDFs', plugin: 'Plugin page', notes: 'Notes', 'action-items': 'Action Items',
  calendar: 'Calendar', schedules: 'Schedules', memory: 'Memory', tasks: 'All Tasks',
  'task-type': 'Task list',
  playground: 'Playground', design: 'Studio Design', slides: 'Office Slides', views: 'Views', view: 'Pinned View', plugins: 'Plugins',
  'agent-plugins': 'Agent Plugins', skills: 'Skills', integrations: 'Integrations', settings: 'Settings', secrets: 'Secrets', activity: 'Activity', trash: 'Trash',
} as const;

const packageSections = ['installed', 'downloaded', 'add', 'marketplace'] as const;
const pageSections: Partial<Record<keyof typeof pageNames, readonly string[]>> = {
  library: ['all', 'media', 'images', 'videos', 'documents'],
  plugins: packageSections, 'agent-plugins': packageSections,
  skills: ['skills', 'add', 'import'],
  playground: ['new', 'saved'],
  schedules: ['history', 'settings'],
  secrets: ['saved', 'passwords'],
  integrations: ['external-mcp', 'always-allow', 'mcp-server', 'webhooks'],
  settings: ['execution', 'action-modes', 'instructions', 'notifications', 'messaging', 'voice', 'privacy', 'language', 'interface', 'memory', 'workspace', 'about'],
};

const pageId = z.enum(Object.keys(pageNames) as [keyof typeof pageNames, ...(keyof typeof pageNames)[]]);
const routes = new Map([['sheets', 'library'], ['library-media', 'library'], ['library-documents', 'library']]);
const uuid = z.uuid();

export const workspaceContext = z.strictObject({
  page: pageId, section: z.string().max(24).optional(), recordId: uuid.optional(), timeZone: z.string().max(80).optional(), taskTypeId: pluginId.optional(),
  taskStatus: taskStatus.optional(), taskOffset: z.number().int().nonnegative().optional(), taskLayout: z.enum(['list', 'board']).optional(), taskPanel: z.literal('references').optional(),
  phoneRunId: uuid.optional(), inboxQueue: z.literal('phone').optional(),
}).refine(({ page, section }) => section === undefined || sectionsFor(page).includes(section));

export type WorkspaceContext = z.infer<typeof workspaceContext>;

export function sectionsFor(page: keyof typeof pageNames): readonly string[] {
  return pageSections[page] ?? [];
}

function taskContext(task: ReturnType<typeof readTaskLocation>, params: URLSearchParams): Partial<WorkspaceContext> {
  if (!task) return {};
  const phoneRunId = task.inbox ? uuid.safeParse(params.get('phoneRun')).data : undefined;
  const inboxQueue = task.inbox && params.get('queue') === 'phone' ? 'phone' : undefined;
  return { recordId: task.id, taskTypeId: task.typeId, taskStatus: task.status, taskOffset: task.offset, taskLayout: task.layout, taskPanel: task.panel, phoneRunId, inboxQueue };
}

export function readWorkspaceContext(hash: string): WorkspaceContext | undefined {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  const [route = '', record] = path.split('/', 2);
  const taskTypeId = route.startsWith('tasks-') ? pluginId.safeParse(route.slice(6)).data : undefined;
  const page = pageId.safeParse(taskTypeId ? 'task-type' : workspacePage(route));
  if (!page.success) return;
  const params = new URLSearchParams(query);
  const sections = sectionsFor(page.data);
  const tab = params.get('tab');
  const section = tab && sections.includes(tab) ? tab : defaultSection(route, sections);
  const recordId = uuid.safeParse(recordFor(route, record, params)).data;
  return { page: page.data, section, recordId, ...taskContext(readTaskLocation(hash), params) };
}

function workspacePage(route: string) {
  return route.startsWith('view-') ? 'view' : routes.get(route) ?? route;
}

function defaultSection(route: string, sections: readonly string[]) {
  if (route === 'library-media') return 'media';
  return route === 'sheets' || route === 'library-documents' ? 'documents' : sections[0];
}

const recordRoutes = new Set(['slides', 'design', 'notes', 'library', 'pdfs']);
const recordQuery = new Map([
  ['views', 'view'], ['playground', 'chart'], ['office-docs', 'id'], ['office-sheets', 'id'],
]);

function recordFor(route: string, record: string | undefined, query: URLSearchParams) {
  if (route.startsWith('view-')) return route.slice(5);
  const key = recordQuery.get(route);
  if (key) return query.get(key);
  if (route === 'action-items') return query.get('item');
  return recordRoutes.has(route) || routes.has(route) ? record : undefined;
}

export function describeWorkspace({ page, section, recordId, taskTypeId, taskStatus, taskLayout, phoneRunId }: WorkspaceContext) {
  const location = section ? `${pageNames[page]} (section: ${section})` : pageNames[page];
  return `Workspace page at the time this turn started: ${location}.${taskTypeId ? ` Task type ID: ${taskTypeId}.` : ''}${recordId ? ` Open record ID: ${recordId}.` : ''}${phoneRunId ? ` Open phone run ID: ${phoneRunId}.` : ''}${taskStatus ? ` Task status filter: ${taskStatus}.` : ''}${taskLayout ? ` Task layout: ${taskLayout}.` : ''}`;
}
