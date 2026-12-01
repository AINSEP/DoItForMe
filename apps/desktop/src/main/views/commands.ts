import { z } from 'zod';
import { viewKey } from '../../contracts/view-catalog.ts';
import { draftOf, type PersistedView } from '../../contracts/views.ts';
import type { ViewStore } from './store.ts';

export function setViewParams(store: ViewStore, view: PersistedView, args: unknown) {
  const changes = z.record(viewKey, z.json()).parse(args);
  return store.edit(view, { ...draftOf(view), params: { ...view.params, ...changes } });
}
