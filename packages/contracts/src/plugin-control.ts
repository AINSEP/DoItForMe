import { z } from 'zod';
import { pluginId } from './plugin-id.js';
import { secretValue } from './secrets.js';

const scopeId = z.string().min(1).max(256).regex(/^[\w.:-]+$/u);
const label = z.string().trim().min(1).max(120);
export const controlScope = z.enum(['collection', 'resource']);
const scopeKey = z.strictObject({ kind: controlScope, id: scopeId });
export const controlOption = scopeKey.extend({ label, detail: z.string().max(250).optional() });
export const controlOffset = z.int().min(0).max(1_000_000);
export const controlInventory = z.strictObject({ options: z.array(controlOption).max(40), nextOffset: controlOffset.nullable() });
export const controlReview = z.strictObject({
  resource: controlOption.extend({ kind: z.literal('resource') }),
  collection: controlOption.extend({ kind: z.literal('collection') }).optional(),
  destination: scopeId,
  /** The plugin cannot say what this target does (a script), so its first run shows a card. */
  askFirst: z.boolean().optional(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/u),
});

export const controlEndpoint = z.string().trim().max(2048).url().refine((value) => {
  const url = URL.parse(value);
  return url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !/[?#]/u.test(value);
}, 'Enter an HTTP or HTTPS URL without credentials, a query, or a fragment.');

const id = z.strictObject({ id: pluginId });
const connected = id.extend({ connectionId: z.uuid() });
export const pluginControlRequest = z.discriminatedUnion('type', [
  id.extend({ type: z.literal('get') }),
  id.extend({ type: z.literal('connect'), connectionId: z.uuid().nullable(), endpoint: controlEndpoint, token: secretValue }),
  connected.extend({ type: z.literal('disconnect') }),
  connected.extend({ type: z.literal('inventory'), offset: controlOffset }),
  connected.extend({ type: z.literal('grant'), scope: scopeKey, granted: z.boolean() }),
]);
export type PluginControlRequest = z.infer<typeof pluginControlRequest>;
export type PluginControlConnection = { connectionId: string; endpoint: string };
export type PluginControlInventory = { options: (z.infer<typeof controlOption> & { granted: boolean })[]; nextOffset: number | null };
export type PluginControlReply<R extends PluginControlRequest> = R extends { type: 'inventory' } ? PluginControlInventory
  : R extends { type: 'connect' } ? PluginControlConnection : R extends { type: 'get' } ? PluginControlConnection | null : void;
