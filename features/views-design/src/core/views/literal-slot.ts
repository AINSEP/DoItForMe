import { draftOf, lookupBinding, type PersistedView, type ViewDraft } from '@difm/contracts';

function canEditSlot(view: PersistedView, node: ViewDraft['spec']['nodes'][number], slot: 'rows' | 'items') {
  if (slot === 'items') return node.component === 'Checklist';
  const flag = lookupBinding(view.bindings, node.id, 'editable')?.source;
  return node.component === 'DataTable' && (flag?.kind === 'literal' ? flag.value : node.props['editable']) === true;
}

export function updateLiteralSlot({ view, nodeId, slot, value }: {
  view: PersistedView; nodeId: string; slot: 'rows' | 'items'; value: ViewDraft['params'][string];
}): ViewDraft {
  const draft = structuredClone(draftOf(view));
  const node = draft.spec.nodes.find(({ id }) => id === nodeId);
  const binding = lookupBinding(draft.bindings, nodeId, slot);
  if (!node || !canEditSlot(view, node, slot) || (binding && binding.source.kind !== 'literal')) throw new Error('This slot needs an action to save changes.');
  if (binding?.source.kind === 'literal') binding.source.value = value;
  else node.props[slot] = value;
  return draft;
}
