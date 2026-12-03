import { z } from 'zod';
import { taskListInput, taskStatus } from '../../../contracts/tasks.ts';
import { componentName, maxViewTableRows, viewCatalog, viewCell, viewKey } from '../../../contracts/view-catalog.ts';
import type { ViewBinding, ViewJson, ViewNode } from '../../../contracts/views.ts';

export const workspaceTimeZone = z.string().max(80).refine((timeZone) => {
  try { new Intl.DateTimeFormat('en', { timeZone }); return true; }
  catch { return false; }
}, 'Use a valid time zone such as America/Los_Angeles.');

export const taskQueryInput = taskListInput.extend({
  status: taskStatus.or(z.literal('open')).optional().describe('An exact status, or open to exclude done, skipped and submitted tasks.'),
  due: z.enum(['overdue', 'today', 'tomorrow', 'this-week', 'next-week', 'next-7-days']).optional()
    .describe('Filter the due-date field in the workspace time zone. Weeks start Monday. next-7-days includes today.'),
  sort: z.enum(['due-asc', 'due-desc']).optional().describe('Sort by due date with undated tasks last.'),
  timeZone: workspaceTimeZone.optional(),
});
export type TaskQuery = z.infer<typeof taskQueryInput>;

export const viewTaskQuery = taskQueryInput.extend({
  format: z.literal('table').optional().describe('Return { rows, total, more } for a DataTable binding selected at ["rows"].'),
  fields: z.array(z.enum(['title', 'due-date', 'status', 'typeId'])).min(1).max(4).optional(),
  limit: z.number().int().min(1).max(maxViewTableRows).optional(),
  offset: z.number().int().nonnegative().max(100_000).optional(),
});

export const inspectViewInput = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().positive(),
  timeZone: workspaceTimeZone.optional(),
  sampleOffset: z.number().int().nonnegative().max(maxViewTableRows).optional(),
});
export type InspectViewInput = z.infer<typeof inspectViewInput>;

const label = z.string().max(160);
export const inspectViewOutput = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().positive(),
  visibleLabels: z.array(label).max(80),
  components: z.array(z.strictObject({
    node: viewKey, component: componentName, visible: z.boolean(),
    rowCount: z.number().int().nonnegative().optional(),
    sampleRows: z.array(z.array(viewCell).max(64)).max(5).optional(),
  })).max(60),
  bindingErrors: z.array(z.strictObject({
    node: viewKey, slot: viewKey.optional(), message: z.string().max(300),
  })).max(180),
});
export type ViewInspection = z.infer<typeof inspectViewOutput>;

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
