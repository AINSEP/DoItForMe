import type { DifmPanel } from '../../nav/panels.ts';

export const MEDIA_PANEL_ID = 'library-media';
export const DOCUMENTS_PANEL_ID = 'library-documents';
export const libraryPanels: readonly DifmPanel[] = [
  {
    id: MEDIA_PANEL_ID, description: 'Imported images and videos.',
    render: { title: 'Media', summary: '', toolbarIcon: 'image-2-line' },
    nav: { label: 'Media', group: 'Library', order: 10, icon: '<rect x="2" y="3" width="14" height="12" rx="2"/><circle cx="6" cy="7" r="1"/><path d="m3 13 4-4 3 3 2-2 3 3"/>' },
  },
  {
    id: DOCUMENTS_PANEL_ID, description: 'Imported and generated documents and files.',
    render: { title: 'Documents', summary: '', toolbarIcon: 'file-text-line' },
    nav: { label: 'Documents', group: 'Library', order: 20, icon: '<path d="M4 2h7l3 3v11H4z M11 2v4h3 M6 9h6 M6 12h6"/>' },
  },
];

export function isLibraryPanel({ id }: { id: string }) {
  return id === MEDIA_PANEL_ID || id === DOCUMENTS_PANEL_ID;
}
