import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ProviderProtocol } from '@jini-ai/agent-runtime/providers/tool-turn';
import { z } from 'zod';
import type { DesktopAgentSummary } from '../contracts/bridge.ts';
import { fastApiId, fastApiLabel } from '../contracts/fast-api.ts';
import type { DesktopSecrets } from './secrets.ts';

const presetsSchema = z.array(z.strictObject({
  id: z.string(), label: z.string(), protocol: z.enum(['anthropic', 'openai', 'google'] satisfies ProviderProtocol[]),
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
  const lookup = db.prepare('SELECT secret_id AS id FROM fast_api_keys WHERE provider = ?');
  const insert = db.prepare('INSERT INTO fast_api_keys (provider, secret_id) VALUES (?, ?)');
  const owner = db.prepare('SELECT provider FROM fast_api_keys WHERE secret_id = ?');
  const secretId = (provider: string) => (lookup.get(provider) as { id: string } | undefined)?.id;
  const configured = () => presets.filter(({ id }) => secretId(id));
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
      const id = preset && secretId(preset.id);
      const apiKey = id && await secrets.resolve({ id });
      if (!preset || !apiKey) return;
      return { protocol: preset.protocol, model: preset.model, apiKey: apiKey.trim() };
    },
    list: () => presets.map(({ id, label, modelLabel }) => ({ id, label, modelLabel, configured: Boolean(secretId(id)) })),
    save: async ({ provider, value }: { provider: string; value: string }) => {
      const preset = presets.find(({ id }) => id === provider);
      if (!preset || secretId(provider)) throw new Error('Choose a provider without a saved API key.');
      await secrets.create({ label: `${preset.label} API key`, value: value.trim(), attach: ({ id }) => { insert.run(provider, id); } });
    },
    usedBy: ({ id }: { id: string }) => owner.get(id) ? [fastApiLabel] : [],
  };
}

export type FastApiKeys = Awaited<ReturnType<typeof loadFastApiKeys>>;
