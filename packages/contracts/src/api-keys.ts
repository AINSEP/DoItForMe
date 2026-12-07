import { z } from 'zod';
import type { PluginCatalogs } from './plugin-i18n.ts';
import { secretCreate, secretValue, secretVersion } from './secrets.ts';

const rowId = z.string().min(1).max(256);
const target = { target: rowId };
export const apiKeyRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('save'), ...target, value: secretValue,
    fields: z.record(z.string(), z.string().max(8192)).optional(), current: secretVersion.nullable() }),
  z.strictObject({ action: z.literal('custom'), ...secretCreate.shape, worksFor: z.array(rowId).max(128) }),
  z.strictObject({ action: z.literal('test'), ...target, ...secretVersion.shape }),
  z.strictObject({ action: z.literal('remove'), ...target, current: secretVersion.nullable() }),
  z.strictObject({ action: z.literal('connect'), ...target }),
]);

export type ApiKeyRequest = z.infer<typeof apiKeyRequest>;
export type ApiKeyStatus = 'missing' | 'saved' | 'connected' | 'invalid' | 'noKey' | 'unavailable';
export type ApiKeyCheck = 'connected' | 'invalid' | 'unavailable';
export type ApiKeyRef = { id: string; expectedRevision: number; last4: string | null };
export type ApiKeyRow = {
  id: string;
  group: 'providers' | 'plugins' | 'custom';
  label: string;
  plugin?: { id: string; name: string; enabled: boolean; i18n?: PluginCatalogs };
  mode: 'key' | 'oauth' | 'channel' | 'none';
  status: ApiKeyStatus;
  helpUrl?: string;
  helpLabel?: string;
  description?: string;
  keyLabel?: string;
  fields?: readonly { name: string; label: string; hint?: string; required?: boolean }[];
  canTest?: boolean;
  requiresEnabled?: boolean;
  credential?: ApiKeyRef;
  last4?: string | null;
  worksFor?: readonly string[];
};

export type ApiKeyInventory = { rows: ApiKeyRow[]; targets: { id: string; label: string }[] };
export const API_KEY_CHANNELS = { request: 'difm:api-keys:request', open: 'difm:api-keys:open' } as const;
export const openKeysToolId = 'ui.open_keys';

export interface ApiKeysBridge {
  open: () => Promise<void>;
  list: () => Promise<ApiKeyInventory>;
  update: (input: Exclude<ApiKeyRequest, { action: 'list' } | { action: 'test' }>) => Promise<void>;
  test: (input: Omit<Extract<ApiKeyRequest, { action: 'test' }>, 'action'>) => Promise<ApiKeyCheck>;
  onOpen: (input: { listener: () => void }) => () => void;
}
