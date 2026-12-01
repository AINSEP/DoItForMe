import type { DifmPanel } from '../../nav/panels.ts';

export const LIBRARY_PANEL_ID = 'library';
export const libraryPanel: DifmPanel = {
  id: LIBRARY_PANEL_ID,
  description: 'Browse imported and generated files.',
  render: { title: 'Library', summary: 'Images, videos and documents.' },
  nav: { label: 'Library', group: 'Work', order: 21, icon: '<path d="M3 3h3v12H3zM7 3h3v12H7zM12 3l3-1 3 12-3 1z"/>' },
};

export const libraryRouteAliases = new Map([
  ['library-media', LIBRARY_PANEL_ID],
  ['library-documents', LIBRARY_PANEL_ID],
  ['pdfs', LIBRARY_PANEL_ID],
  ['sheets', LIBRARY_PANEL_ID],
]);
