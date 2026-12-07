import { z } from 'zod';
import type { DifmPanel } from '../../nav/panels.ts';

export const slidesPanelId = 'slides';
export const slidesPanel: DifmPanel = {
  id: slidesPanelId, description: 'Create, edit and present slide decks.',
  render: { title: 'Slides', summary: 'Slide decks' },
  nav: { label: 'Slides', group: 'Office', order: 30, icon: '<rect x="2" y="3" width="14" height="10" rx="1.5"/><path d="M9 13v3m-3 0h6M5 7h8M5 10h4"/>' },
};
export const slidesHash = (id?: string) => id ? `#/slides/${id}` : '#/slides';
export const deckIdFromHash = (hash: string) => z.uuid().safeParse(hash.replace(/^#\/?/u, '').split(/[/?]/u)[1]).data;

export function presentationFromHash(hash: string) {
  const [, , action, mode, slide] = hash.replace(/^#\/?/u, '').split(/[/?]/u);
  const slideId = z.uuid().safeParse(slide).data;
  if (action === 'present' && (mode === 'presenter' || mode === 'audience') && slideId) return { mode, slideId } as const;
}
