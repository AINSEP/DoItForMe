import type { DifmPanel } from './panel.ts';

export const MEMORY_PANEL_ID = 'memory';
export const memoryPanel: DifmPanel = {
  id: MEMORY_PANEL_ID,
  description: 'Review what your assistants remember.',
  render: { title: 'Memory', summary: 'What the AI remembers about you: facts, preferences and how-to instructions it uses in every chat.' },
  nav: { label: 'Memory', group: 'Work', order: 35, icon: '<rect x="4" y="2" width="10" height="14" rx="2"/><path d="M7 6h4M7 9h4M7 12h2"/>' },
};
