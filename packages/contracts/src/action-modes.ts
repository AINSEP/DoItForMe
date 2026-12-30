import { z } from 'zod';

export const actionModes = ['plugin', 'browser-tab', 'computer'] as const;
export const actionMode = z.enum(actionModes);
export type ActionMode = z.infer<typeof actionMode>;
export const runtimeId = z.enum(['computer-use']);
export type RuntimeId = z.infer<typeof runtimeId>;
export const actionModeChannels = { request: 'difm:action-modes:request', changed: 'difm:action-modes:changed' } as const;

const target = z.string().trim().min(1).max(250);
const modeTarget = { mode: actionMode, target };
export const actionRoute = z.strictObject({
  site: target.optional(),
  app: target.optional(),
  plugin: z.strictObject({ id: target, tool: target }).optional(),
  computer: z.boolean().optional(),
}).refine(({ app, site, plugin }) => Boolean(app || site || plugin), 'Choose a site, app or plugin.');
export type ActionRoute = z.infer<typeof actionRoute>;
export type ActionChoice = { mode: ActionMode; target: string; permission: 'allowed' | 'ask'; active: boolean };
export const actionModeRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.enum(['state', 'audit']) }),
  z.strictObject({ action: z.literal('toggle'), mode: actionMode, enabled: z.boolean() }),
  z.strictObject({ action: z.literal('chromeIntegration'), enabled: z.boolean() }),
  z.strictObject({ action: z.literal('permission'), ...modeTarget, allowed: z.boolean() }),
  z.strictObject({ action: z.literal('preview'), input: actionRoute }),
  z.strictObject({ action: z.literal('stop'), mode: z.enum(['browser-tab', 'computer']) }),
  z.strictObject({ action: z.enum(['runtime', 'install', 'remove']), id: runtimeId }),
]);


export type ActionModeState = {
  enabled: Record<ActionMode, boolean>;
  chromeIntegration: { claude: boolean };
  permissions: Record<ActionMode, string[]>;
  active: Partial<Record<ActionMode, string>>;
};
export type RuntimeStatus = { supported: boolean; installed: boolean; installing: boolean; bytes: number };
export type ActionAudit = {
  targetName?: string;
  operationLabel?: string;
  runDisplay?: import('./activity.ts').ActivityRunDisplay;
  at: number; runId: string; mode: ActionMode; target: string; operation: string; outcome: 'completed' | 'stopped' | 'failed' | 'declined' };
export type ActionRun = { id: string; modes: ActionMode[]; at: number; conversationId?: string; messageId?: string };
type RequestMap = {
  state: ActionModeState; toggle: ActionModeState; chromeIntegration: ActionModeState; permission: ActionModeState; stop: ActionModeState;
  preview: ActionChoice | null; runtime: RuntimeStatus; install: RuntimeStatus; remove: RuntimeStatus; audit: { entries: ActionAudit[]; runs: ActionRun[] };
};
type Request = z.infer<typeof actionModeRequest>;
export interface ActionModesBridge {
  request<K extends keyof RequestMap>(input: Extract<Request, { action: K }> | (Request & { action: K })): Promise<RequestMap[K]>;
  onChanged(input: { listener: () => void }): () => void;
}
