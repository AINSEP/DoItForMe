import type { DifmPanel } from './panel.ts';

export const notesPanels: readonly DifmPanel[] = [
  { id: 'action-items', description: 'Review suggested tasks from Library documents.',
    render: { title: 'Action Items', summary: 'To-dos the AI spotted in your documents. Approve to add them.' },
    nav: { label: 'Action Items', group: 'Work', order: 25, icon: '<path d="M3 5l1 1 2-2m2 1h7M3 9l1 1 2-2m2 1h7M3 13l1 1 2-2m2 1h7"/>' } },
];
