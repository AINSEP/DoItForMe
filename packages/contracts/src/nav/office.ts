import type { DifmPanel } from './panel.ts';

export const officePanels: readonly DifmPanel[] = [
  { id: 'office-docs', description: 'Write and manage documents.', render: { title: 'Docs', summary: '' },
    nav: { label: 'Docs', group: 'Office', order: 10, icon: '<path d="M4 2h7l3 3v11H4zM11 2v4h3M6 9h6M6 12h6"/>' } },
  { id: 'office-sheets', description: 'Build and manage spreadsheets.', render: { title: 'Sheets', summary: '' },
    nav: { label: 'Sheets', group: 'Office', order: 20, icon: '<rect x="2" y="3" width="14" height="12" rx="2"/><path d="M2 7h14M7 7v8"/>' } },
];
