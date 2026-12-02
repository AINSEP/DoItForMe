import { z } from 'zod';
import { secretValue } from './secrets.ts';

export const fastApiId = 'fast-api';
export const fastApiLabel = 'Fast (API key)';
export const apiKeyChannel = 'difm:secrets:api-keys';

const providerId = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/u);
export const apiKeyRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('save'), provider: providerId, value: secretValue }),
]);

export type ApiKeyPreset = { id: string; label: string; modelLabel: string; configured: boolean };
export type ApiKeyRequest = z.input<typeof apiKeyRequest>;
