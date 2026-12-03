import { FILES_PANEL_ID, fileItemKey } from '../contracts/index.ts';
import { z } from 'zod';

export function filesRoute(hash: string) {
  const [path = '', query] = hash.replace(/^#\/?/u, '').split('?', 2);
  if (path !== FILES_PANEL_ID) return undefined;
  const params = new URLSearchParams(query);
  return { all: params.get('all') === '1', folder: z.uuid().safeParse(params.get('folder')).data ?? null, item: fileItemKey.safeParse(params.get('item')).data };
}
