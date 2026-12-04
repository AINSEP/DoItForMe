/**
 * @file DIFM's built-in pages, as DATA.
 *
 * The sidebar is derived from this array by `buildNav` (`nav-model.ts`); nothing hard-codes nav
 * JSX. Each panel's `render` is plain data too (its title and fallback copy), not a component, so
 * this array can later be loaded from `app.db` and extended by users and plugins (for example a
 * "YouTube Videos" page) without code changes. Panel ids are stable route ids: never rename one.
 *
 * Icons are inner SVG markup for an 18x18 stroked glyph (`viewBox="0 0 18 18"`,
 * `stroke="currentColor"`), the convention `@jini-ai/admin`'s Sidebar renders.
 */
import { officePanels } from '../pages/office/routes.ts';
import { pdfsPanel } from '../pages/pdfs/routes.ts';
import { libraryPanels } from '../pages/library/panels.ts';
import { filesPanel } from '../../features/files/contracts/index.ts';
import type { PluginPageEntry } from '../../contracts/plugin-ui.ts';
import { sidebarSectionLabels } from '../../contracts/sidebar.ts';
import { todoTypeId, type ListedTaskType } from '../../contracts/tasks.ts';
import type { AdminPanel } from '@jini-ai/admin/core';
import { notesPanels } from '../pages/notes/panels.ts';
import { slidesPanel } from '../pages/slides/routes.ts';
import { designPanel } from '../pages/design/routes.ts';
import { memoryPanel } from '../pages/memory/panel.ts';
import { dashboardPage } from '../../contracts/dashboard.ts';

/** Page metadata used by the toolbar and fallback view. */
export interface PageContent {
  readonly title: string;
  readonly summary: string;
  readonly toolbarIcon?: string;
  readonly savedViewId?: string;
  readonly pluginPage?: PluginPageEntry;
  readonly taskView?: { inbox: boolean; typeId?: string };
}

export type DifmPanel = AdminPanel<PageContent>;

const GROUP_WORK = 'Work';
const GROUP_TASKS = 'Tasks';
export const GROUP_ADDONS = 'Add-ons';
export const GROUP_STUDIO = 'Studio';
export const GROUP_SYSTEM = 'Administration';

/** The home page id; also where an empty or unknown route lands. */
export const HOME_PANEL_ID = 'chat';
export const SCHEDULES_PANEL_ID = 'schedules';
export const ACTIVITY_PANEL_ID = 'activity';

// Remix Icon dashboard-line, scaled to the sidebar's 18×18 SVG wrapper.
const dashboardIcon = '<path transform="scale(.75)" stroke="none" fill="currentColor" d="M14 21C13.4477 21 13 20.5523 13 20V12C13 11.4477 13.4477 11 14 11H20C20.5523 11 21 11.4477 21 12V20C21 20.5523 20.5523 21 20 21H14ZM4 13C3.44772 13 3 12.5523 3 12V4C3 3.44772 3.44772 3 4 3H10C10.5523 3 11 3.44772 11 4V12C11 12.5523 10.5523 13 10 13H4ZM9 11V5H5V11H9ZM4 21C3.44772 21 3 20.5523 3 20V16C3 15.4477 3.44772 15 4 15H10C10.5523 15 11 15.4477 11 16V20C11 20.5523 10.5523 21 10 21H4ZM5 19H9V17H5V19ZM15 19H19V13H15V19ZM13 4C13 3.44772 13.4477 3 14 3H20C20.5523 3 21 3.44772 21 4V8C21 8.55228 20.5523 9 20 9H14C13.4477 9 13 8.55228 13 8V4ZM15 5V7H19V5H15Z"/>';

export const DIFM_PANELS: readonly DifmPanel[] = [
  {
    id: dashboardPage,
    description: 'See urgent notifications and work waiting on you.',
    render: { title: 'Dashboard', toolbarIcon: 'dashboard-line', summary: '' },
    nav: { label: 'Dashboard', order: 0, icon: dashboardIcon },
  },
  {
    id: HOME_PANEL_ID,
    description: 'Ask for an outcome, drop in files, and follow each run.',
    render: { title: 'Chat', toolbarIcon: 'home-4-line', summary: 'Start a chat or continue a conversation.' },
    nav: { label: 'Chat', order: 10, icon: '<path d="M3.5 3h11A1.5 1.5 0 0 1 16 4.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3h-2A1.5 1.5 0 0 1 2 10.5v-6A1.5 1.5 0 0 1 3.5 3z"/>' },
  },
  {
    id: 'work-inbox',
    description: 'Tasks that need your attention.',
    render: { title: 'Inbox', summary: 'Tasks that need your attention.', taskView: { inbox: true } },
    nav: { label: 'Inbox', group: GROUP_WORK, order: 10, icon: '<path d="M2 10l3-6h8l3 6v4H2zM2 10h4l1 2h4l1-2h4"/>' },
  },
  memoryPanel,
  ...notesPanels.filter(({ id }) => id !== 'notes' && id !== 'library'),
  pdfsPanel,
  ...officePanels,
  { id: 'calendar', description: 'See task due dates, schedules, and Google Calendar events.', render: { title: 'Calendar', summary: '' },
    nav: { label: 'Calendar', group: GROUP_WORK, order: 29, icon: '<rect x="2" y="4" width="14" height="12" rx="2"/><path d="M2 8h14M6 2v4m6-4v4M6 11h1m4 0h1M6 13h1"/>' } },
  { id: SCHEDULES_PANEL_ID, description: 'Create schedules and review their runs.', render: { title: 'Schedules', summary: 'Schedules run while Do It For Me is open.' }, nav: { label: 'Schedules', group: GROUP_WORK, order: 30, icon: '<circle cx="9" cy="9" r="6"/><path d="M9 5v4l3 2"/>' } },
  {
    id: 'tasks',
    description: 'Browse tasks across all types.',
    render: { title: 'All Tasks', summary: 'Browse tasks across all types.', taskView: { inbox: false } },
    nav: { label: 'All Tasks', group: GROUP_TASKS, order: 10, icon: '<path d="M7 4h8M7 9h8M7 14h8M3 4h1M3 9h1M3 14h1"/>' },
  },
  filesPanel,
  ...libraryPanels,
  slidesPanel,
  designPanel,
  {
    id: 'playground',
    description: 'Open a visualization from Chat or start a new one.',
    render: { title: 'Playground', toolbarIcon: 'layout-4-line', summary: 'An empty canvas for charts and other interactive views.' },
    nav: { label: 'Playground', group: GROUP_STUDIO, order: 20, icon: '<path d="M4 3h10v3H4zM4 9h10v6H4z"/><circle cx="6.5" cy="12" r="1"/>' },
  },
  {
    id: 'plugins',
    description: 'Install and enable app plugins.',
    render: { title: 'Plugins', toolbarIcon: 'shopping-bag-3-line', summary: 'Preview the installed and downloaded app plugin catalog.' },
    nav: { label: 'Plugins', group: GROUP_ADDONS, order: 10, icon: '<path d="M7 2v3H4v9h10V5h-3V2H7z"/>' },
  },
  {
    id: 'agent-plugins',
    description: 'Guidance and tools that teach and equip the assistant.',
    render: { title: 'Agent Plugins', summary: 'Preview portable packages for the assistant.' },
    nav: { label: 'Agent Plugins', group: GROUP_ADDONS, order: 20, icon: '<circle cx="8" cy="8" r="2.25"/><path d="M8 2v2.25M8 11.75V14M2 8h2.25M11.75 8H14M4.5 4.5l1.6 1.6M9.9 9.9l1.6 1.6M4.5 11.5l1.6-1.6M9.9 6.1l1.6-1.6"/>' },
  },
  {
    id: 'skills',
    description: 'Reusable instructions the assistant can apply.',
    render: { title: 'Skills', summary: 'Browse installed skills or preview a skill source.' },
    nav: { label: 'Skills', group: GROUP_ADDONS, order: 30, icon: '<path d="M9 2.5l1.9 3.9 4.1.6-3 2.9.7 4.1L9 12.1 5.3 14l.7-4.1-3-2.9 4.1-.6z"/>' },
  },
  {
    id: 'integrations',
    description: 'External MCP connections and their readiness.',
    render: { title: 'Integrations', summary: 'Preview configuration for MCP servers and other integrations.' },
    nav: { label: 'Integrations', group: GROUP_ADDONS, order: 40, icon: '<rect x="2.5" y="4" width="13" height="10" rx="2"/><circle cx="6.5" cy="9" r="1.25"/><circle cx="11.5" cy="9" r="1.25"/>' },
  },
  {
    id: 'settings',
    description: 'Agents, local data, and Chrome pairing.',
    render: { title: 'Settings', toolbarIcon: 'settings-3-line', summary: 'Configure the desktop interface and review the local agent.' },
    nav: { label: 'Settings', group: GROUP_SYSTEM, order: 10, icon: '<circle cx="9" cy="9" r="2.25"/><path d="M9 2v2M9 14v2M2 9h2M14 9h2M4 4l1.4 1.4M12.6 12.6L14 14M4 14l1.4-1.4M12.6 5.4L14 4"/>' },
  },
  {
    id: ACTIVITY_PANEL_ID,
    description: 'Review assistant tool attempts and tool gaps.',
    render: { title: 'Activity', summary: 'Assistant tool attempts and tool gaps.' },
    nav: { label: 'Activity', group: GROUP_SYSTEM, order: 30, icon: '<path d="M2 9h3l2-5 3 10 2-5h4"/>' },
  },
  {
    id: 'trash',
    description: 'Restore deleted records or permanently delete them.',
    render: { title: 'Trash', toolbarIcon: 'delete-bin-line', summary: 'Review deleted items.' },
    nav: { label: 'Trash', group: GROUP_SYSTEM, order: 40, icon: '<path d="M3 5h12M6 5V3h6v2M5 5l1 10h6l1-10M8 8v4m2-4v4"/>' },
  },
  {
    id: 'secrets',
    description: 'Manage encrypted API keys and credentials.',
    render: { title: 'Secrets', summary: 'View and update saved secrets.' },
    nav: { label: 'Secrets', group: GROUP_SYSTEM, order: 20, icon: '<circle cx="6" cy="7" r="3"/><path d="M8.5 9.5l5 5m-2-2 2-2"/>' },
  },
];

export function taskTypePanels({ types }: { types: readonly ListedTaskType[] }): DifmPanel[] {
  return types.filter(({ enabled }) => enabled).map(({ id, plural }) => ({
    id: `tasks-${id}`, description: `Browse ${plural.toLowerCase()}.`,
    render: { title: plural, summary: '', taskView: { inbox: false, typeId: id } },
    nav: { label: plural, group: id === todoTypeId ? GROUP_TASKS : sidebarSectionLabels.custom, order: 20, icon: '<rect x="3" y="3" width="12" height="12" rx="2"/><path d="M6 9l2 2 4-4"/>' },
  }));
}
