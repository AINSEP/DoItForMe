import { collectionReference, collectionQuery } from '@difm/contracts';
import { viewAction } from '@difm/contracts';
import type { ViewDraft } from '@difm/contracts';

function mapRecordAction(node: ViewDraft['spec']['nodes'][number], slot: string, resolve: (ref: string) => string) {
  const action = viewAction.safeParse(node.props[slot]);
  if (!action.success || action.data.command !== 'record.create') return;
  const collection = resolve(collectionReference.parse(action.data.args['collection']));
  node.props[slot] = { ...action.data, args: { ...action.data.args, collection } };
}

export function mapCollections(input: ViewDraft, resolve: (ref: string) => string): ViewDraft {
  const draft = structuredClone(input);
  for (const node of draft.spec.nodes) {
    if (node.component === 'Collection') node.props['collection'] = resolve(collectionReference.parse(node.props['collection']));
    for (const slot of ['action', 'onChange']) mapRecordAction(node, slot, resolve);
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
