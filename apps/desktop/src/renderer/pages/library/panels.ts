import type { DifmPanel } from '../../nav/panels.ts';

export const MEDIA_PANEL_ID = 'library-media';
export const DOCUMENTS_PANEL_ID = 'library-documents';
const mediaPanel: DifmPanel =
  {
    id: MEDIA_PANEL_ID, description: 'Imported images and videos.',
    render: { title: 'Media', summary: '' },
    nav: { label: 'Media', group: 'Files', order: 10, icon: '<rect x="2" y="3" width="14" height="12" rx="2"/><circle cx="6" cy="7" r="1"/><path d="m3 13 4-4 3 3 2-2 3 3"/>' },
  };
export const LIBRARY_PANEL_ID = 'library';
export const libraryPanel: DifmPanel = {
  id: LIBRARY_PANEL_ID,
  description: 'Browse imported and generated files.',
  render: { title: 'Library', summary: 'Images, videos and documents.' },
  nav: { label: 'Library', group: 'Files', order: 20, icon: '<path d="M3 3h3v12H3zM7 3h3v12H7zM12 3l3-1 3 12-3 1z"/>' },
};

export const libraryPanels = [mediaPanel, libraryPanel];

export const libraryRouteAliases = new Map([
  ['library-documents', LIBRARY_PANEL_ID],
  ['pdfs', LIBRARY_PANEL_ID],
  ['sheets', LIBRARY_PANEL_ID],
]);
