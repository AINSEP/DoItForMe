import { z } from 'zod';
import { officeHref } from '../../../contracts/office.ts';
export { officePanels } from '@difm/contracts';

export function currentOfficeId(hash = location.hash) {
  const [path, query] = hash.replace(/^#\/?/u, '').split('?');
  if (path !== 'office-docs' && path !== 'office-sheets') return undefined;
  return z.uuid().safeParse(new URLSearchParams(query).get('id')).data;
}

export function legacyOfficeRoute(hash = location.hash) {
  const [route] = hash.replace(/^#\/?/u, '').split('?');
  if (route === 'sheets') return '#/office-sheets';
  if (route === 'notes') return '#/office-docs';
  const match = /^notes\/([a-f0-9-]{36})$/iu.exec(route ?? '');
  const id = z.uuid().safeParse(match?.[1]).data;
  if (id) return officeHref({ id, kind: 'Document' });
}
