import { FILES_PANEL_ID, fileItemKey } from '../contracts/index.ts';
import { z } from 'zod';
import type { DifmPanel } from '../../../renderer/nav/panels.ts';

/** First item of the Files group, directly under the Tasks section. */
export const filesPanel: DifmPanel = {
  id: FILES_PANEL_ID, description: 'Folders for all your files, docs, sheets, slides and designs.',
  render: { title: 'Files', summary: 'Folders for everything you keep.' },
  nav: { label: 'Files', group: 'Files', order: 5, icon: '<path d="M2 5.5A1.5 1.5 0 0 1 3.5 4H7l1.5 1.5h6A1.5 1.5 0 0 1 16 7v6.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 2 13.5z"/>' },
};

export function filesRoute(hash: string) {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  if (path !== FILES_PANEL_ID) return undefined;
  const params = new URLSearchParams(query);
  return { folder: z.uuid().safeParse(params.get('folder')).data ?? null, item: fileItemKey.safeParse(params.get('item')).data };
}
