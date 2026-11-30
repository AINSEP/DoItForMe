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
}

export type DifmPanel = AdminPanel<PageContent>;

export const GROUP_ADDONS = 'Add-ons';
export const GROUP_SYSTEM = 'System';

/** The home page id; also where an empty or unknown route lands. */
export const HOME_PANEL_ID = 'chat';

export const DIFM_PANELS: readonly DifmPanel[] = [
  {
    id: HOME_PANEL_ID,
    description: 'Ask for an outcome, drop in files, and follow each run.',
    render: { title: 'Chat', summary: 'Threads, file drops, the agent picker, and run status will live here.' },
    nav: { label: 'Chat', order: 10, icon: '<path d="M3 4.5A1.5 1.5 0 014.5 3h9A1.5 1.5 0 0115 4.5v6a1.5 1.5 0 01-1.5 1.5H8l-3.5 3v-3h0A1.5 1.5 0 013 10.5z"/>' },
  },
  {
    id: 'playground',
    description: 'Open a visualization from Chat or start a new one.',
    render: { title: 'Playground', summary: 'Documents, data tables, and charts the assistant builds will open here.' },
    nav: { label: 'Playground', order: 20, icon: '<rect x="2.5" y="2.5" width="13" height="13" rx="2"/><path d="M5.5 12V9.5M9 12V6M12.5 12V8"/>' },
  },
  {
    id: 'plugins',
    description: 'Install and enable app plugins.',
    render: { title: 'Plugins', summary: 'The bundled catalog with install and enable controls will live here.' },
    nav: { label: 'Plugins', group: GROUP_ADDONS, order: 10, icon: '<path d="M7 2.5v3M11 2.5v3"/><path d="M4.5 5.5h9v3a4.5 4.5 0 01-9 0z"/><path d="M9 13v2.5"/>' },
  },
  {
    id: 'agent-plugins',
    description: 'Guidance and tools that teach and equip the assistant.',
    render: { title: 'Agent Plugins', summary: 'Portable agent plugins and the tools they declare will be managed here.' },
    nav: { label: 'Agent Plugins', group: GROUP_ADDONS, order: 20, icon: '<rect x="3.5" y="5.5" width="11" height="8.5" rx="2.5"/><path d="M9 5.5V3M7 9.5v.01M11 9.5v.01"/>' },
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
    nav: { label: 'Integrations', group: GROUP_ADDONS, order: 40, icon: '<path d="M7.5 10.5l3-3"/><path d="M8.5 5l1.3-1.3a2.5 2.5 0 013.5 3.5L12 8.5M6 9.5l-1.3 1.3a2.5 2.5 0 003.5 3.5L9.5 13"/>' },
  },
  {
    id: 'settings',
    description: 'Agents, local data, and Chrome pairing.',
    render: { title: 'Settings', summary: 'Agent engines, local data, and Chrome pairing settings will live here.' },
    nav: { label: 'Settings', group: GROUP_SYSTEM, order: 10, icon: '<circle cx="9" cy="9" r="2.25"/><path d="M9 2v2M9 14v2M2 9h2M14 9h2M4 4l1.4 1.4M12.6 12.6L14 14M4 14l1.4-1.4M12.6 5.4L14 4"/>' },
  },
];
