import { z } from 'zod';
import { draftOf, viewKey, type PersistedView, type ViewDraft } from '@difm/contracts';

export function setViewParams(store: { edit: (view: PersistedView, draft: ViewDraft) => PersistedView }, view: PersistedView, args: unknown) {
  const changes = z.record(viewKey, z.json()).parse(args);
  return store.edit(view, { ...draftOf(view), params: { ...view.params, ...changes } });
}
