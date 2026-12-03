import { z } from 'zod';

const pickerOption = z.string().min(1).max(256).regex(/^(?!-)[^\u0000-\u001f\u007f]+$/u).refine((value) => value === value.trim());
export const agentSelectionInput = z.strictObject({ agentId: z.string().min(1).max(120), model: pickerOption.optional(), reasoning: pickerOption.optional() });
const runSelection = z.strictObject({
  agentId: agentSelectionInput.shape.agentId.optional().describe('Installed task engine ID from chat.agents.'),
  model: pickerOption.optional().describe('Model ID from chat.agents. Use default to use the engine default.'),
});
export const taskRunInput = z.strictObject({ id: z.uuid(), ...runSelection.shape });
const reviewTarget = z.strictObject({ id: z.uuid(), approvalId: z.uuid() });
export const taskRunRefreshInput = reviewTarget;
export const taskReviewEdits = z.array(z.strictObject({ id: z.uuid(), content: z.string().trim().min(1).max(16_000) })).min(1).max(30);
export const taskRunReviewInput = z.discriminatedUnion('decision', [
  reviewTarget.extend({ decision: z.literal('approve') }),
  reviewTarget.extend({ decision: z.literal('reject') }),
  reviewTarget.extend({ decision: z.literal('edit'), edits: taskReviewEdits }),
]);
