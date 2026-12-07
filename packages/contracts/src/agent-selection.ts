import { z } from 'zod';

export const pickerOption = z.string().min(1).max(256).regex(/^(?!-)[^\u0000-\u001f\u007f]+$/u).refine((value) => value === value.trim());
export const agentSelectionInput = z.strictObject({ agentId: z.string().min(1).max(120), model: pickerOption.optional(), reasoning: pickerOption.optional() });
