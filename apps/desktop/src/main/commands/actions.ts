import { z } from 'zod';
import { jsonOutput } from '@difm/commands';

export { command } from './service.ts';
export { jsonOutput };
export const emptyInput = z.strictObject({});

/** Native renderer operations may return binary data or use a platform file picker. */
export const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const;
