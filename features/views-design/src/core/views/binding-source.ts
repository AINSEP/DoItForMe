import type { ViewBinding, ViewDraft } from '@difm/contracts';

type Args = ViewDraft['params'];
type Source = Exclude<ViewBinding['source'], { kind: 'literal' }>;

export function checkCollectionSource(node: ViewDraft['spec']['nodes'][number], slot: string, source: Source) {
  if (node.component === 'Collection' && slot === 'data' &&
    (source.kind !== 'query' || source.command !== 'record.query' ||
      source.args?.['collection'] !== node.props['collection'])) {
    throw new Error('Bind the collection view to its own Records query.');
  }
}

export function bindingPath(source: Source, args: Args, path: ViewBinding['select']) {
  // Older table bindings read the rows directly or used numeric array paths.
  if (source.kind === 'query' && source.command === 'tasks.list' && args['format'] === 'table'
    && (!path?.length || typeof path[0] === 'number')) return ['rows', ...(path ?? [])];
  return path;
}
