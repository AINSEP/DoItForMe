import { z } from 'zod';

export { agentSelectionInput, taskRunInput, taskRunRefreshInput, taskRunReviewInput } from './execution.ts';

export const actionItemRoute = '#/action-items';
export const actionItemHref = (id: string) => `${actionItemRoute}?item=${id}`;

export const actionItemsQuery = z.strictObject({
  id: z.uuid().optional(),
  before: z.number().int().positive().optional(),
});
export const actionItemsDecision = z.strictObject({ id: z.uuid(), approve: z.boolean() });
export function actionItemsNeedsPlugin() {
  return { status: 'needs_plugin' as const, href: actionItemRoute,
    continuation: { command: 'plugin.enable' as const, input: { id: 'action-items' as const, enabled: true as const } } };
}

export { agentSelectionChanged, readTaskLocation, taskHash, taskOpenChannel, taskOpenInput, type TaskLocation } from '@difm/contracts';
