import type { DifmPanel } from '../../nav/panels.ts';

export const notesPanels: readonly DifmPanel[] = [
  { id: 'notes', description: 'Write and search linked notes.',
    render: { title: 'Notes', summary: 'Write and search notes.' },
    nav: { label: 'Notes', group: 'Work', order: 23, icon: '<path d="M4 2h10v10l-4 4H4zM10 16v-4h4M6 6h6M6 9h6"/>' } },
  { id: 'library', description: 'Open PDFs, notes, documents and images.',
    render: { title: 'Library', summary: 'Source documents and images.' },
    nav: { label: 'Library', group: 'Work', order: 21, icon: '<path d="M3 3h3v12H3zM7 3h3v12H7zM12 3l3-1 3 12-3 1z"/>' } },
  { id: 'action-items', description: 'Review suggested tasks from Library documents.',
    render: { title: 'Action Items', summary: 'Review suggested tasks.' },
    nav: { label: 'Action Items', group: 'Work', order: 25, icon: '<path d="M3 5l1 1 2-2m2 1h7M3 9l1 1 2-2m2 1h7M3 13l1 1 2-2m2 1h7"/>' } },
];
