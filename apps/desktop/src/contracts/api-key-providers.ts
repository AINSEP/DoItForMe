import type { ProviderPreset } from '@jini-ai/core/contracts/execution';
import { DEFAULT_PROVIDER_PRESETS } from '@jini-ai/integrations/media-providers/catalog';

export type ApiKeyProbe = { url: string; header: string; prefix?: string; headers?: Record<string, string>; invalidStatuses?: readonly number[] };

const settings = new Map<string, { apiKeyConsoleUrl: string; probe?: ApiKeyProbe }>([
  ['anthropic', { apiKeyConsoleUrl: 'https://platform.claude.com/settings/keys', probe: {
    url: 'https://api.anthropic.com/v1/models', header: 'x-api-key', headers: { 'anthropic-version': '2023-06-01' },
  } }],
  ['openai', { apiKeyConsoleUrl: 'https://platform.openai.com/api-keys', probe: {
    url: 'https://api.openai.com/v1/models', header: 'Authorization', prefix: 'Bearer ',
  } }],
  ['azure-openai', { apiKeyConsoleUrl: 'https://learn.microsoft.com/azure/ai-foundry/openai/how-to/create-resource' }],
  ['google-gemini', { apiKeyConsoleUrl: 'https://aistudio.google.com/api-keys', probe: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models', header: 'x-goog-api-key', invalidStatuses: [400, 401, 403],
  } }],
  ['openrouter', { apiKeyConsoleUrl: 'https://openrouter.ai/settings/keys', probe: {
    url: 'https://openrouter.ai/api/v1/key', header: 'Authorization', prefix: 'Bearer ',
  } }],
]);

const deepInfra: ProviderPreset = {
  id: 'deepinfra', title: 'DeepInfra', kind: 'gateway', protocol: 'openai',
  baseUrl: 'https://api.deepinfra.com/v1/openai', preferredModels: [], apiKeyConsoleUrl: 'https://deepinfra.com/dash/keys',
};

export const apiKeyProviders: readonly (ProviderPreset & { probe?: ApiKeyProbe })[] =
  [...DEFAULT_PROVIDER_PRESETS, ...(!DEFAULT_PROVIDER_PRESETS.some(({ id }) => id === deepInfra.id) ? [deepInfra] : [])]
    .map((preset: ProviderPreset) => ({ ...settings.get(preset.id), ...preset }));
