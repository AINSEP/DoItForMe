import { z } from 'zod';

export const geminiToolState = z.enum(['ready', 'setup-required', 'conflict', 'permissions', 'unreadable']);
/** `others` names what else is switched on when that keeps the tools from connecting: names only. */
export const geminiToolStatus = z.strictObject({ state: geminiToolState, canSetup: z.boolean(), others: z.array(z.string()).optional() });
export type GeminiToolState = z.infer<typeof geminiToolState>;
export type GeminiToolStatus = z.infer<typeof geminiToolStatus>;
/** On an error the app wrote itself because Gemini needs setting up. The chat shows its message as written. */
export const geminiToolsSetupCode = 'GEMINI_TOOLS_SETUP';
export const geminiToolsEvalSetupHint = 'Open Do It For Me Settings → AI agent and approve “Let Gemini use Do It For Me tools” once before running agy evals.';

export type GeminiTools = { status: (workspace?: string) => Promise<GeminiToolState>; blockers?: () => Promise<string[]>; setup: () => Promise<GeminiToolState>; requireReady: (state: GeminiToolState, evaluation: boolean) => void };
