import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fetchModelCatalog, getModelInfo, listModels } from '@jini-ai/agent-harness';
import { z } from 'zod';
import type { VaultCredentialUse, VaultFastApiUse } from '@difm/contracts';
import { fastApiId, fastApiLabel } from '@difm/contracts';
import { apiKeysVaultScope } from './desktop-vault.ts';

const presetsSchema = z.array(z.strictObject({
  id: z.string(), vaultProvider: z.string().optional(), label: z.string(), protocol: z.enum(['anthropic', 'openai', 'google']),
})).refine((rows) => rows.every(({ id, protocol, vaultProvider }) =>
  protocol === 'google' ? id === 'gemini' && vaultProvider === 'google-gemini' : id === protocol && !vaultProvider));

type Preset = z.infer<typeof presetsSchema>[number];

// Older selections stored only the provider's native ID. These namespaces are
// needed to route them offline. New choices explicitly record their provider.
function nativeId(preset: Preset, model: string) {
  const prefix = preset.id + '/';
  if (model.startsWith(prefix)) return model.slice(prefix.length);
  const legacy = { anthropic: 'claude-', google: 'gemini-', openai: 'gpt-' };
  return model.startsWith(legacy[preset.protocol]) ? model : undefined;
}

type Listing = typeof listModels;
async function choices(preset: Preset, resolve: () => Promise<string | undefined>, list: Listing) {
  const key = (await resolve())?.trim();
  if (!key) return [];
  const result = await list(preset.protocol, key);
  if (!result.ok) return [];
  return (result.models ?? []).flatMap(({ id, label }) => {
    if (!id || id.includes(key) || label.includes(key)) return [];
    return [{ provider: preset.protocol, native: id, id: preset.id + '/' + id, label: preset.label + ' · ' + label }];
  });
}

type CatalogLoader = typeof fetchModelCatalog;
type Choice = Awaited<ReturnType<typeof choices>>[number];

async function price({ provider, native }: Choice, loadCatalog: CatalogLoader) {
  const info = await getModelInfo(provider, native, { loadCatalog });
  const cost = info?.cost;
  // No token mix is known before the first turn. Compare equal volumes of input and output.
  if (!cost || !(cost.input > 0 && cost.output > 0)) return Infinity;
  return cost.input + cost.output;
}

async function cheapestFirst(rows: Choice[], load: CatalogLoader) {
  if (rows.length < 2) return rows;
  // Share one public catalog request. A missing price must never hide a listed model.
  const catalog = Promise.resolve().then(() => load());
  const prices = await Promise.allSettled(rows.map((row) => price(row, () => catalog)));
  let best = Infinity;
  let first = 0;
  prices.forEach((result, index) => {
    if (result.status === 'fulfilled' && result.value < best) {
      best = result.value;
      first = index;
    }
  });
  return [...rows.slice(first, first + 1), ...rows.slice(0, first), ...rows.slice(first + 1)];
}

async function discoverModels(presets: Preset[], keyFor: (preset: Preset) => Promise<string | undefined>, list: Listing, load: CatalogLoader) {
  // A failure belongs to one provider. Never forward its response or thrown error.
  const results = await Promise.allSettled(presets.map((preset) => choices(preset, () => keyFor(preset), list)));
  const rows = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
  return (await cheapestFirst(rows, load)).map(({ id, label }) => ({ id, label }));
}

export async function loadFastApiKeys({ db, bundledDir, secrets, list = listModels, loadCatalog = fetchModelCatalog }: {
  loadCatalog?: CatalogLoader; list?: Listing; db: DatabaseSync; bundledDir: string; secrets: VaultCredentialUse }) {
  const file = await readFile(path.join(bundledDir, fastApiId, 'presets.json'), 'utf8');
  return bindFastApiKeys({ db, list, loadCatalog, presets: presetsSchema.parse(JSON.parse(file)), secrets });
}

function bindFastApiKeys({ db, list, loadCatalog, presets, secrets }: { list: Listing; loadCatalog: CatalogLoader;
  db: DatabaseSync; presets: z.infer<typeof presetsSchema>; secrets: VaultCredentialUse;
}) {
  db.exec(`CREATE TABLE IF NOT EXISTS fast_api_keys (
    provider TEXT PRIMARY KEY, secret_id TEXT NOT NULL UNIQUE REFERENCES secrets_vault(id) ON DELETE CASCADE
  ) STRICT`);
  const lookup = db.prepare(`SELECT id FROM secrets_vault WHERE workspace_id = ? AND owner_key = ? AND kind = 'vendor'
    AND principal_id IS NULL AND binding IS NULL AND provider = ? ORDER BY updated_at DESC, id DESC LIMIT 1`);
  const legacy = db.prepare('SELECT secret_id AS id FROM fast_api_keys k JOIN secrets_vault v ON v.id = k.secret_id WHERE k.provider = ? AND v.provider IN (?, ?)');
  const presetForProvider = (provider: string) => presets.find((preset) => (preset.vaultProvider ?? preset.id) === provider);
  const legacyIdFor = (provider: string) => {
    const preset = presetForProvider(provider);
    return preset && (legacy.get(preset.id, preset.id, provider) as { id: string } | undefined)?.id;
  };
  const secretId = (preset: typeof presets[number]) =>
    (lookup.get(apiKeysVaultScope.workspaceId, apiKeysVaultScope.ownerKey, preset.vaultProvider ?? preset.id) as { id: string } | undefined)?.id
      ?? legacyIdFor(preset.vaultProvider ?? preset.id);
  const configured = () => presets.filter((preset) => secretId(preset));
  const modelFor = (model?: string) => configured().find((preset) => !model || nativeId(preset, model));
  const keyFor = async (preset: Preset) => {
    const id = secretId(preset);
    return id && secrets.resolve({ id });
  };
  const discover = () => discoverModels(configured(), keyFor, list, loadCatalog);
  return {
    engine: async (selected?: string) => {
      const models = await discover();
      const preset = selected && modelFor(selected);
      if (preset && !models.some(({ id }) => id === selected)) models.push({ id: selected, label: preset.label + ' · ' + selected });
      if (!models.length) return;
      return { id: fastApiId, name: fastApiLabel, available: true, version: null, supportsTools: true, models, reasoningOptions: [], supportsCustomModel: false } as const;
    },
    supports: (model?: string) => Boolean(modelFor(model)),
    resolve: async (model?: string): ReturnType<VaultFastApiUse['resolve']> => {
      const choice = model ?? (await discover())[0]?.id;
      const preset = choice && modelFor(choice);
      if (!preset) return;
      const apiKey = (await keyFor(preset))?.trim();
      const id = nativeId(preset, choice);
      if (apiKey && id) return { protocol: preset.protocol, model: id, apiKey };
    },
    openCodeKey: async () => {
      const row = lookup.get(apiKeysVaultScope.workspaceId, apiKeysVaultScope.ownerKey, 'opencode') as { id: string } | undefined;
      return row && secrets.resolve({ id: row.id });
    },
    presetForProvider,
    legacyIdFor,
    usedBy: ({ id }: { id: string }) => presets.some((preset) => secretId(preset) === id) ? [fastApiLabel] : [],
  };
}

export type FastApiKeys = Awaited<ReturnType<typeof loadFastApiKeys>>;
