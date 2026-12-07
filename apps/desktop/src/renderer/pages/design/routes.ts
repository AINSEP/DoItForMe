import { z } from 'zod';
import { designBoardHash } from '../../../contracts/design.ts';
import type { DifmPanel } from '../../nav/panels.ts';

export const designPanelId = 'design';
export const designPanel: DifmPanel = {
  id: designPanelId, description: 'AI-designed mobile and web screens on a canvas.',
  render: { title: 'Design', summary: 'Design boards' },
  nav: { label: 'Design', group: 'Studio', order: 10, icon: '<rect x="2" y="2.5" width="6" height="11" rx="1.5"/><rect x="10" y="5" width="6" height="8.5" rx="1"/><path d="M8 8h2"/>' },
};
export const designHash = (id?: string) => id ? designBoardHash(id) : '#/design';
export const boardIdFromHash = (hash: string) => z.uuid().safeParse(hash.replace(/^#\/?/u, '').split(/[/?]/u)[1]).data;
