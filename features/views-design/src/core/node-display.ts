import { bindingKey, viewCatalog, type SlotData, type ViewBinding, type ViewInspection, type ViewNode } from '@difm/contracts';

export function resolveNodeDisplay(node: ViewNode, bindings: ViewBinding[], slots: SlotData) {
  const props: ViewNode['props'] = node.component === 'Widget' ? {} : { ...node.props };
  const errors: ViewInspection['bindingErrors'] = [];
  for (const binding of bindings) {
    const state = slots[bindingKey(binding)];
    const value = binding.source.kind === 'literal' ? binding.source.value : state?.value;
    if (value !== undefined) props[binding.slot] = value;
    if (state?.error) errors.push({ node: node.id, slot: binding.slot, message: state.error });
  }
  const parsed = viewCatalog[node.component].safeParse(node.component === 'Widget' ? node.props : props);
  return { props, errors, parsed };
}
