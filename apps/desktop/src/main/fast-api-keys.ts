import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ProviderProtocol } from '@jini-ai/agent-runtime/providers/tool-turn';
import { z } from 'zod';
import type { DesktopAgentSummary } from '../contracts/bridge.ts';
import { fastApiId, fastApiLabel } from '../contracts/fast-api.ts';
import { apiKeysVaultScope } from './desktop-vault.ts';
import type { DesktopSecrets } from './secrets.ts';

const presetsSchema = z.array(z.strictObject({
  id: z.string(), vaultProvider: z.string().optional(), label: z.string(), protocol: z.enum(['anthropic', 'openai', 'google'] satisfies ProviderProtocol[]),
  model: z.string(), modelLabel: z.string(),
}));

export async function loadFastApiKeys({ db, bundledDir, secrets }: { db: DatabaseSync; bundledDir: string; secrets: DesktopSecrets }) {
  const file = await readFile(path.join(bundledDir, fastApiId, 'presets.json'), 'utf8');
  return bindFastApiKeys({ db, presets: presetsSchema.parse(JSON.parse(file)), secrets });
}

function bindFastApiKeys({ db, presets, secrets }: {
  db: DatabaseSync; presets: z.infer<typeof presetsSchema>; secrets: DesktopSecrets;
}) {
  db.exec(`CREATE TABLE IF NOT EXISTS fast_api_keys (
    provider TEXT PRIMARY KEY, secret_id TEXT NOT NULL UNIQUE REFERENCES secrets_vault(id) ON DELETE CASCADE
  ) STRICT`);
  const lookup = db.prepare(`SELECT id FROM secrets_vault WHERE workspace_id = ? AND owner_key = ? AND kind = 'vendor'
    AND principal_id IS NULL AND binding IS NULL AND provider = ? ORDER BY updated_at DESC, id DESC LIMIT 1`);
  const legacy = db.prepare('SELECT secret_id AS id FROM fast_api_keys WHERE provider = ?');
  const presetForProvider = (provider: string) => presets.find((preset) => (preset.vaultProvider ?? preset.id) === provider);
  const legacyIdFor = (provider: string) => {
    const preset = presetForProvider(provider);
    return preset && (legacy.get(preset.id) as { id: string } | undefined)?.id;
  };
  const secretId = (preset: typeof presets[number]) =>
    (lookup.get(apiKeysVaultScope.workspaceId, apiKeysVaultScope.ownerKey, preset.vaultProvider ?? preset.id) as { id: string } | undefined)?.id
      ?? legacyIdFor(preset.vaultProvider ?? preset.id);
  const configured = () => presets.filter((preset) => secretId(preset));
  const modelFor = (model?: string) => configured().find((preset) => !model || preset.model === model);
  return {
    engine: (): DesktopAgentSummary | undefined => {
      const models = configured().map(({ model, label, modelLabel }) => ({ id: model, label: `${label} · ${modelLabel}` }));
      if (!models.length) return;
      return { id: fastApiId, name: fastApiLabel, available: true, version: null, supportsTools: true, models, reasoningOptions: [], supportsCustomModel: false };
    },
    supports: (model?: string) => Boolean(modelFor(model)),
    resolve: async (model?: string) => {
      const preset = modelFor(model);
      const id = preset && secretId(preset);
      const apiKey = id && await secrets.resolve({ id });
      if (!preset || !apiKey) return;
      return { protocol: preset.protocol, model: preset.model, apiKey: apiKey.trim() };
    },
    presetForProvider,
    legacyIdFor,
    usedBy: ({ id }: { id: string }) => presets.some((preset) => secretId(preset) === id) ? [fastApiLabel] : [],
  };
}

export type FastApiKeys = Awaited<ReturnType<typeof loadFastApiKeys>>;
