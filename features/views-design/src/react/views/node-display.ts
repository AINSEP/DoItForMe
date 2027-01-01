import { materializeCustomView } from '@jini-ai/canvas/views/core';
import { resolveDynamicValue } from '@jini-ai/protocol/a2ui';
import { containerCatalog, slotBinding } from '../../core/views/custom-view.ts';
import { bindingKey, viewCatalog, type SlotData, type ViewBinding, type ViewInspection, type ViewNode } from '@difm/contracts';

export function resolveNodeDisplay(node: ViewNode, bindings: ViewBinding[], slots: SlotData) {
  const widget = node.component === 'Widget';
  const props: ViewNode['props'] = widget ? {} : { ...node.props };
  const dataModel: ViewNode['props'] = {};
  const errors: ViewInspection['bindingErrors'] = [];
  bindings.forEach((binding) => {
    const state = slots[bindingKey(binding)];
    const value = binding.source.kind === 'literal' ? binding.source.value : state?.value;
    if (value !== undefined) dataModel[bindingKey(binding)] = value;
    if (state?.error) errors.push({ node: node.id, slot: binding.slot, message: state.error });
  });
  if (bindings.length) {
    const rendered = boundInputs(node, bindings);
    if (rendered.ok) {
      const ctx = { catalog: containerCatalog.runtime, side: 'renderer' as const, dataModel };
      Object.entries(rendered.document.nodes[0]!.props['inputs'] as ViewNode['props']).forEach(([slot, value]) => {
        const resolved = resolveDynamicValue({ value, ctx });
        if (resolved.ok) props[slot] = resolved.value as ViewNode['props'][string];
      });
    } else errors.push({ node: node.id, message: 'Invalid view binding.' });
  }
  const parsed = viewCatalog[node.component].safeParse(widget ? node.props : props);
  return { props, errors, parsed };
}

function boundInputs(node: ViewNode, bindings: ViewBinding[]) {
  // A live slot can have no saved default. Only the render snapshot gets a target for it.
  // Keep widget inputs separate from widget configuration, including slots named id or children.
  const inputs = Object.fromEntries(bindings.map(({ slot }) => [slot, null]));
  return materializeCustomView({
    catalog: containerCatalog, rootId: node.id,
    value: { version: 1, catalogId: containerCatalog.runtime.catalogId, rootId: node.id, title: node.id,
      nodes: [{ id: node.id, component: node.component, props: { inputs } }] },
    bindings: bindings.map(slotBinding).map((binding) => ({ ...binding, property: '/inputs' + binding.property })),
  });
}
