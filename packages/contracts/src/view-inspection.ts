import { z } from 'zod';
import { taskQueryInput, workspaceTimeZone } from './task-query.ts';
import { componentName, maxViewTableRows, viewCell, viewKey } from './view-catalog.ts';

export const viewTaskQuery = taskQueryInput.extend({
  format: z.literal('table').optional().describe('Return { rows, total, more } for a DataTable binding selected at ["rows"].'),
  fields: z.array(z.enum(['title', 'due-date', 'status', 'priority', 'typeId'])).min(1).max(5).optional(),
  limit: z.number().int().min(1).max(maxViewTableRows).optional(),
  offset: z.number().int().nonnegative().max(100_000).optional(),
});

export const inspectViewInput = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().positive(),
  timeZone: workspaceTimeZone.optional(),
  binding: z.strictObject({ node: viewKey, slot: viewKey, offset: z.number().int().nonnegative().optional() })
    .optional().describe('Read the selected slot as redacted JSON. Continue with nextOffset for long results.'),
  sampleOffset: z.number().int().nonnegative().max(maxViewTableRows).optional(),
});
export type InspectViewInput = z.infer<typeof inspectViewInput>;

const label = z.string().max(160);
export const inspectViewOutput = z.strictObject({
  id: z.uuid(),
  revision: z.number().int().positive(),
  binding: z.strictObject({ node: viewKey, slot: viewKey, json: z.string().max(8000), nextOffset: z.number().int().optional() }).optional(),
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
