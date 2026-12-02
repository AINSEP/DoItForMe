import { z } from 'zod';
import { contributionId, type PluginPageEntry } from './plugin-ui.ts';

export const pluginPageRoute = z.string().regex(/^plugin\/[a-z0-9][a-z0-9-]{0,79}\/[a-z][a-z0-9-]{0,63}$/u);
export const pluginPageCommand = z.string().regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/u).max(100);
export const simulationInput = z.strictObject({
  destination: z.string().trim().min(1).max(100),
  message: z.string().trim().min(1).max(240),
  response: z.enum(['acknowledged', 'lost']),
});
export type SimulationInput = z.infer<typeof simulationInput>;
export type EffectReceipt = {
  id: string; digest: string; command: string; actor: string; origin: string; created: number; expires: number;
  status: 'pending' | 'declined' | 'unknown' | 'applied';
  payload: SimulationInput;
};

export const pluginPageRuntimeRequest = [
  z.strictObject({ type: z.literal('pluginPageAccess'), contribution: contributionId, digest: z.hash('sha256'), grant: z.boolean() }),
  z.strictObject({ type: z.literal('pluginPageMount'), route: pluginPageRoute }),
  z.strictObject({ type: z.literal('pluginPageCommand'), token: z.uuid(), command: pluginPageCommand, payload: z.json() }),
  z.strictObject({ type: z.literal('pluginPageRelease'), token: z.uuid() }),
  z.strictObject({ type: z.literal('effectDecision'), id: z.uuid(), digest: z.hash('sha256'), approve: z.boolean() }),
] as const;
export type PluginRuntimeRequest = z.infer<(typeof pluginPageRuntimeRequest)[number]>;
export type PluginPageMount = { token: string; title: string; commands: PluginPageEntry['commands'] };
export type FrameCommandResult =
  | { value: string | boolean | null }
  | { approval: EffectReceipt };
