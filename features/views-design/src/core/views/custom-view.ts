import { bindingKey, componentName, jsonRecord, viewContainers, type ViewBinding, type ViewDraft } from '@difm/contracts';
import type { Catalog } from '@jini-ai/protocol/a2ui';

// Structure accepts unresolved slots. The host checks component values after resolving the approved data.
export const containerCatalog = {
  runtime: {
    catalogId: 'difm', functions: new Map(),
    components: new Map(componentName.options.map((name) => [name, {
      kind: viewContainers.has(name) ? 'container' : 'text', propsSchema: jsonRecord,
    }])),
  } satisfies Catalog,
  childSlots: new Map([...viewContainers].map((name) => [name, {
    keys: ['children'], encode: (nodes: readonly { id: string }[]) => ({ children: nodes.map(({ id }) => id) }),
  }])),
};

export function viewDocument({ spec }: ViewDraft) {
  return { version: 1 as const, catalogId: containerCatalog.runtime.catalogId, rootId: spec.root, title: spec.title, nodes: spec.nodes };
}

/** Slot names and node ids are view keys. The model contains only values resolved for this revision. */
export function slotBinding(binding: ViewBinding) {
  const key = bindingKey(binding);
  return { nodeId: binding.node, property: `/${binding.slot}`, path: `/${key}`, approvalId: key };
}
