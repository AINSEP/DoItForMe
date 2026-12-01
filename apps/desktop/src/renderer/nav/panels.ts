/**
 * @file DIFM's built-in pages, as DATA.
 *
 * The sidebar is derived from this array by `buildNav` (`nav-model.ts`); nothing hard-codes nav
 * JSX. Each panel's `render` is plain data too (what its placeholder says), not a component, so
 * this array can later be loaded from `app.db` and extended by users and plugins (for example a
 * "YouTube Videos" page) without code changes. Panel ids are stable route ids: never rename one.
 *
 * Icons are inner SVG markup for an 18x18 stroked glyph (`viewBox="0 0 18 18"`,
 * `stroke="currentColor"`), the convention `@jini-ai/admin`'s Sidebar renders.
 */
import type { AdminPanel } from '@jini-ai/admin/core';

/** What a placeholder page shows until the real page exists. */
export interface PageContent {
  readonly title: string;
  readonly summary: string;
  readonly toolbarIcon?: string;
}

export type DifmPanel = AdminPanel<PageContent>;

export const GROUP_ADDONS = 'Add-ons';
export const GROUP_STUDIO = 'Studio';
export const GROUP_SYSTEM = 'Administration';

/** The home page id; also where an empty or unknown route lands. */
export const HOME_PANEL_ID = 'chat';

export const DIFM_PANELS: readonly DifmPanel[] = [
  {
    id: HOME_PANEL_ID,
    description: 'Ask for an outcome, drop in files, and follow each run.',
    render: { title: 'Chat', toolbarIcon: 'home-4-line', summary: 'Threads, file drops, the agent picker, and run status will live here.' },
    nav: { label: 'Chat', order: 10, icon: '<rect x="2" y="2" width="6" height="6" rx="1.5"/><rect x="10" y="2" width="6" height="9" rx="1.5"/><rect x="2" y="10" width="6" height="6" rx="1.5"/><rect x="10" y="13" width="6" height="3" rx="1.5"/>' },
  },
  {
    id: 'playground',
    description: 'Open a visualization from Chat or start a new one.',
    render: { title: 'Playground', toolbarIcon: 'layout-4-line', summary: 'Documents, data tables, and charts the assistant builds will open here.' },
    nav: { label: 'Playground', group: GROUP_STUDIO, order: 20, icon: '<path d="M4 3h10v3H4zM4 9h10v6H4z"/><circle cx="6.5" cy="12" r="1"/>' },
  },
  {
    id: 'plugins',
    description: 'Install and enable app plugins.',
    render: { title: 'Plugins', toolbarIcon: 'shopping-bag-3-line', summary: 'The bundled catalog with install and enable controls will live here.' },
    nav: { label: 'Plugins', group: GROUP_ADDONS, order: 10, icon: '<path d="M7 2v3H4v9h10V5h-3V2H7z"/>' },
  },
  {
    id: 'agent-plugins',
    description: 'Guidance and tools that teach and equip the assistant.',
    render: { title: 'Agent Plugins', summary: 'Portable agent plugins and the tools they declare will be managed here.' },
    nav: { label: 'Agent Plugins', group: GROUP_ADDONS, order: 20, icon: '<circle cx="8" cy="8" r="2.25"/><path d="M8 2v2.25M8 11.75V14M2 8h2.25M11.75 8H14M4.5 4.5l1.6 1.6M9.9 9.9l1.6 1.6M4.5 11.5l1.6-1.6M9.9 6.1l1.6-1.6"/>' },
  },
  {
    id: 'skills',
    description: 'Reusable instructions the assistant can apply.',
    render: { title: 'Skills', summary: 'Installed skills and their details will be listed here.' },
    nav: { label: 'Skills', group: GROUP_ADDONS, order: 30, icon: '<path d="M9 2.5l1.9 3.9 4.1.6-3 2.9.7 4.1L9 12.1 5.3 14l.7-4.1-3-2.9 4.1-.6z"/>' },
  },
  {
    id: 'integrations',
    description: 'External MCP connections and their readiness.',
    render: { title: 'Integrations', summary: 'External MCP servers, accounts, and connection status will live here.' },
    nav: { label: 'Integrations', group: GROUP_ADDONS, order: 40, icon: '<rect x="2.5" y="4" width="13" height="10" rx="2"/><circle cx="6.5" cy="9" r="1.25"/><circle cx="11.5" cy="9" r="1.25"/>' },
  },
  {
    id: 'settings',
    description: 'Agents, local data, and Chrome pairing.',
    render: { title: 'Settings', toolbarIcon: 'settings-3-line', summary: 'Agent engines, local data, and Chrome pairing settings will live here.' },
    nav: { label: 'Settings', group: GROUP_SYSTEM, order: 10, icon: '<circle cx="9" cy="9" r="2.25"/><path d="M9 2v2M9 14v2M2 9h2M14 9h2M4 4l1.4 1.4M12.6 12.6L14 14M4 14l1.4-1.4M12.6 5.4L14 4"/>' },
  },
];
