import type { DifmPanel } from './panel.ts';

export const notesPanels: readonly DifmPanel[] = [
  { id: 'notes', description: 'Write and search linked notes.',
    render: { title: 'Notes', summary: 'Write and search notes.' },
    nav: { label: 'Notes', group: 'Work', order: 23, icon: '<path d="M4 2h10v10l-4 4H4zM10 16v-4h4M6 6h6M6 9h6"/>' } },
  { id: 'action-items', description: 'Review suggested tasks from Library documents.',
    render: { title: 'Action Items', summary: 'To-dos the AI spotted in your documents. Approve to add them.' },
    nav: { label: 'Action Items', group: 'Work', order: 25, icon: '<path d="M3 5l1 1 2-2m2 1h7M3 9l1 1 2-2m2 1h7M3 13l1 1 2-2m2 1h7"/>' } },
];
