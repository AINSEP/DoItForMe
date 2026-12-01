import type { DifmPanel } from '../../nav/panels.ts';

export const sheetsPanel: DifmPanel = {
  id: 'sheets',
  description: 'Edit CSV and Excel files in your Library.',
  render: { title: 'Sheets', summary: '', toolbarIcon: 'table-line' },
  nav: { label: 'Sheets', group: 'Library', order: 30,
    icon: '<rect x="2" y="3" width="14" height="12" rx="1.5"/><path d="M2 7h14M2 11h14M7 3v12M12 3v12"/>' },
};
