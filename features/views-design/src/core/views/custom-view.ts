import { bindingKey, componentName, jsonRecord, viewContainers, type ViewBinding, type ViewDraft } from '@difm/contracts';
import type { CanvasCatalog, CanvasDocument, CustomViewBinding } from '@jini-ai/canvas/views/core';

// Structure accepts unresolved slots. The host checks component values after resolving the approved data.
export const containerCatalog: CanvasCatalog = {
  runtime: {
    catalogId: 'difm', functions: new Map(),
    components: new Map(componentName.options.map((name) => [name, {
      kind: viewContainers.has(name) ? 'container' : 'text', propsSchema: jsonRecord,
    }])),
  },
  childSlots: new Map([...viewContainers].map((name) => [name, {
    keys: ['children'], encode: (nodes) => ({ children: nodes.map(({ id }) => id) }),
  }])),
};

export function viewDocument({ spec }: ViewDraft): CanvasDocument {
  return { version: 1, catalogId: containerCatalog.runtime.catalogId, rootId: spec.root, title: spec.title, nodes: spec.nodes };
}

/** Slot names and node ids are view keys. The model contains only values resolved for this revision. */
export function slotBinding(binding: ViewBinding): CustomViewBinding {
  const key = bindingKey(binding);
  return { nodeId: binding.node, property: `/${binding.slot}`, path: `/${key}`, approvalId: key };
}
