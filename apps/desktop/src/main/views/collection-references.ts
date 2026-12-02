import { collectionReference, collectionQuery } from '../../contracts/records.ts';
import { viewAction } from '../../contracts/view-catalog.ts';
import type { ViewDraft } from '../../contracts/views.ts';

export function mapCollections(input: ViewDraft, resolve: (ref: string) => string): ViewDraft {
  const draft = structuredClone(input);
  for (const node of draft.spec.nodes) {
    if (node.component === 'Collection') node.props['collection'] = resolve(collectionReference.parse(node.props['collection']));
    for (const slot of ['action', 'onChange']) {
      const action = viewAction.safeParse(node.props[slot]);
      if (action.success && action.data.command === 'record.create') {
        node.props[slot] = { ...action.data, args: { ...action.data.args, collection: resolve(collectionReference.parse(action.data.args['collection'])) } };
      }
    }
  }
  for (const { source } of draft.bindings) {
    if (source.kind !== 'query' || source.command !== 'record.query') continue;
    const { collection } = collectionQuery.pick({ collection: true }).parse({ collection: source.args?.['collection'] });
    source.args = { ...source.args, collection: resolve(collection) };
  }
  return draft;
}

export function mapTemplateCollections(draft: ViewDraft, collections: Record<string, string>) {
  return mapCollections(draft, (ref) => {
    if (!ref.startsWith('@') || !Object.hasOwn(collections, ref.slice(1))) {
      throw new Error(`The template references an undeclared collection: ${ref}.`);
    }
    return collections[ref.slice(1)]!;
  });
}
