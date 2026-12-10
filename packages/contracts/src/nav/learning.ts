import type { DifmPanel } from './panel.ts';

export const LEARNING_PANEL_ID = 'learning';
export const learningPanel: DifmPanel = {
  id: LEARNING_PANEL_ID,
  description: 'See, undo and review what the assistant learned.',
  render: { title: 'Learning', summary: 'What the AI learned from your chats: a feed of changes you can undo or edit, and a Needs review list for anything risky.' },
  nav: { label: 'Learning', group: 'Work', order: 36, icon: '<path d="M9 2 2 6l7 4 7-4z"/><path d="M4.5 8v4c0 1 2 2.5 4.5 2.5s4.5-1.500 4.5-2.500V8"/>' },
};
