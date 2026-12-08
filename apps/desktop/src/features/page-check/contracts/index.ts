export { taskQueryInput, workspaceTimeZone, type TaskQuery, viewTaskQuery, inspectViewInput, inspectViewOutput, type InspectViewInput, type ViewInspection } from '@difm/contracts';
import { viewCatalog, type ViewBinding, type ViewJson, type ViewNode, type ViewInspection } from '@difm/contracts';

export type SlotState = { value?: ViewJson; error?: string };
export type SlotData = Readonly<Record<string, SlotState>>;
export const bindingKey = ({ node, slot }: Pick<ViewBinding, 'node' | 'slot'>) => `${node}.${slot}`;
export const isTaskBinding = ({ source }: ViewBinding) => source.kind === 'query' && source.command === 'tasks.list';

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
