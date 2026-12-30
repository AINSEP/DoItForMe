import { z } from 'zod';
import type { DifmPanel } from './panel.ts';

export const PDFS_PANEL_ID = 'pdfs';

/** Office › PDFs, first in the Office group (Docs is 10). */
export const pdfsPanel: DifmPanel = {
  id: PDFS_PANEL_ID, description: 'Drop in PDFs, read, fill and sign them.',
  render: { title: 'PDFs', summary: 'Drop in PDFs, read, fill and sign them.' },
  nav: { label: 'PDFs', group: 'Office', order: 5, icon: '<path d="M4 2h7l3 3v11H4zM11 2v4h3"/><path d="M6 10.5h1.2a1 1 0 0 0 0-2H6v4M9.5 8.5v4h.8a1.6 1.6 0 0 0 1.6-1.6v-.8a1.6 1.6 0 0 0-1.6-1.6z"/>' },
};

/** The PDFs page keeps its list and its drop zone on separate tabs. */
export const pdfsTabs = ['list', 'add'] as const;
export type PdfsTab = typeof pdfsTabs[number];
export const pdfsTabHash = (tab: PdfsTab) => `#/${PDFS_PANEL_ID}?tab=${tab}`;

export function pdfsTabFromHash(hash: string): PdfsTab {
  return /[?&]tab=add(?:&|$)/u.test(hash) ? 'add' : 'list';
}

export const pdfsHash = (id?: string) => id ? `#/${PDFS_PANEL_ID}/${id}` : `#/${PDFS_PANEL_ID}`;

export function pdfIdFromHash(hash: string) {
  const [route, record] = hash.replace(/^#\/?/u, '').split('?')[0]!.split('/');
  return route === PDFS_PANEL_ID ? z.uuid().safeParse(record).data : undefined;
}
