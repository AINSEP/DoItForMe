import { z } from 'zod';
import { activityQuery } from '../../../contracts/activity.ts';

export const activityListInput = activityQuery.extend({
  view: activityQuery.shape.view.default('attempts'),
  period: z.enum(['today', 'last-hour']).optional(),
  changesOnly: z.boolean().optional(),
});

export const undoTargetInput = z.strictObject({});
