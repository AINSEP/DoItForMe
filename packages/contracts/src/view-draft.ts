import { z } from 'zod';
import { componentName, jsonRecord, viewKey, viewLabel } from './view-catalog.ts';

const args = jsonRecord.optional();
export const viewSource = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('literal'), value: z.json() }),
  z.strictObject({ kind: z.literal('query'), command: z.enum(['view.params', 'tasks.list', 'calendar.today', 'record.query']), args }),
  z.strictObject({ kind: z.literal('connector'), target: z.enum(['plugin', 'external']),
    id: z.string().min(1).max(128), tool: z.string().min(1).max(128), args }),
]);
const refreshPolicy = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('manual') }),
  z.strictObject({ mode: z.literal('onOpen') }),
  z.strictObject({ mode: z.literal('interval'), seconds: z.number().int().min(30).max(86_400) }),
]);
export const viewBinding = z.strictObject({
  node: viewKey, slot: viewKey, source: viewSource, refresh: refreshPolicy,
  select: z.array(z.union([z.string().min(1).max(120), z.number().int().nonnegative()])).max(12).optional(),
});
export const viewNode = z.strictObject({
  id: viewKey, component: componentName, label: viewLabel.optional(), props: jsonRecord,
  children: z.array(viewKey).max(60).optional(),
});
export const viewSpec = z.strictObject({ title: viewLabel, root: viewKey, nodes: z.array(viewNode).min(1).max(60) });
export const viewDraft = z.strictObject({ spec: viewSpec, bindings: z.array(viewBinding).max(120), params: jsonRecord });
export type ViewDraft = z.infer<typeof viewDraft>;
export type ViewNode = z.infer<typeof viewNode>;
export type ViewBinding = z.infer<typeof viewBinding>;
export type ViewJson = z.infer<ReturnType<typeof z.json>>;
