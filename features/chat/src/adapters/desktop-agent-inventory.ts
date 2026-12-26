import { AGENT_DEFS, detectAgents, runtimeSupportsExternalTools, type ProbedAgentModels } from '@jini-ai/agent-runtime';
import { summarizeAgent } from '@jini-ai/agent-runtime/inventory';
import { concreteModelOptions } from '@jini-ai/agent-runtime/model-selection';
import type { RuntimeAgentDef } from '@jini-ai/core/contracts/agents';
import type { AgentInventorySummary } from '@jini-ai/core/contracts/agents/inventory';
import { orFallback } from '@jini-ai/core/errors/idioms';
import { isAgentExecutorSupported } from '@jini-ai/daemon';
import type { SetupEngine } from '@difm/contracts';
import type { DesktopAgentSummary } from '@difm/contracts';
import { chatEngineIds, externalDriverEngineId } from '@difm/contracts';
import { isAppToolOpenCodeModel, isFreeModel, isProviderModel } from '../core/open-code.ts';

const mainAgents = process.env['JINI_EXTERNAL_DRIVER'] === '1'
  ? [externalDriverEngineId]
  : chatEngineIds;

type ModelProbe = Pick<ProbedAgentModels, 'models' | 'catalog' | 'defaultModelResolution'>;
type AgentRuntimePorts = Parameters<typeof summarizeAgent>[0]['ports'];
type InventoryPorts = Pick<AgentRuntimePorts, 'resolveLaunch'> & {
  providers?: () => Promise<string[]>;
  probeModels: (input: { def: RuntimeAgentDef }, options?: { force: boolean }) => Promise<ModelProbe>;
};
export type ScanAgents = (input: { rescan: boolean; selectedAgentId?: string | undefined; onDetected?: (agents: DesktopAgentSummary[]) => void }) => Promise<DesktopAgentSummary[]>;

function pickerRank({ id }: { id: string }) {
  const rank = mainAgents.indexOf(id);
  return rank === -1 ? mainAgents.length : rank;
}

const desktopDefs = AGENT_DEFS.filter((def) => mainAgents.includes(def.id) && isAgentExecutorSupported({ def }));
const defsById = new Map(desktopDefs.map((def) => [def.id, def]));

export function desktopAgentDef({ id }: { id: string }): RuntimeAgentDef | undefined {
  return defsById.get(id);
}

function pickerCatalog({ catalog }: { catalog: NonNullable<ModelProbe['catalog']> }) {
  const { source, freshness, fetchedAt, expiresAt, coverage, launchFingerprint } = catalog;
  return { source, freshness, fetchedAt, expiresAt, coverage, launchFingerprint };
}

function pickerModel({ id, label, reasoning, identityKind, resolvedId }: ModelProbe['models'][number]) {
  return { id, label,
    ...(identityKind === undefined ? {} : { identityKind }),
    ...(reasoning === undefined ? {} : { reasoning }),
    ...(resolvedId === undefined ? {} : { resolvedId }),
  };
}

/** Models the owner always wants offered, even before (or without) a live CLI catalog. */
const pinnedModels: Readonly<Record<string, readonly { id: string; label: string }[]>> = {
  codex: [{ id: 'gpt-6.2-sol', label: 'GPT-6.2-Sol' }, { id: 'gpt-6.1-sol', label: 'GPT-6.1-Sol' }],
};

function withPinnedModels<T extends { id: string }>({ agentId, models }: { agentId: string; models: readonly T[] }) {
  const missing = (pinnedModels[agentId] ?? []).filter(({ id }) => !models.some((model) => model.id === id));
  if (!missing.length) return models;
  const lead = models[0]?.id === 'default' ? models.slice(0, 1) : [];
  return [...lead, ...missing, ...models.slice(lead.length)];
}

function discoveredModels(probe?: ModelProbe) {
  if (probe?.catalog?.source === 'offline-fallback') return [];
  return probe?.catalog?.models ?? probe?.models ?? [];
}

function inventoryModels({ row, probe }: { row: AgentInventorySummary; probe?: ModelProbe }) {
  const discovered = probe?.catalog?.models ?? probe?.models;
  return withPinnedModels({ agentId: row.id, models: discovered ? discovered.map(pickerModel) : row.models });
}

// The public catalog includes unconfigured providers and a free CLI default.
// Only a configured concrete model is safe to select without another click.
function openCodeModels(probe: ModelProbe | undefined, providers: string[]) {
  const resolution = probe?.defaultModelResolution;
  // Jini reports recent-model history as config-file too. It can rank an eligible model.
  const preferred = resolution?.status === 'resolved' && resolution.source === 'config-file' ? resolution.id : undefined;
  // auth.json covers logins. Jini adds the providers from OpenCode's effective configuration (IDs only, never options).
  const configured = new Set([...providers, ...(probe?.catalog?.configuredProviders ?? []).map(({ id }) => id)]);
  // Free models are listed for any provider, but selecting one always takes a click.
  // The disk cache holds the whole public catalog, so it cannot show which models OpenCode can use.
  const live = probe?.catalog?.source !== 'cli-cache';
  const models = discoveredModels(probe).flatMap((model) => {
    if (!isProviderModel(model.id)) return [];
    const provider = model.id.slice(0, model.id.indexOf('/'));
    const free = isFreeModel(model);
    if (!configured.has(provider) && !(free && live)) return [];
    const label = provider + ' · ' + model.label;
    const named = free && !/\bfree\b/iu.test(label) ? label + ' (Free)' : label;
    return [{ ...pickerModel(model), label: isAppToolOpenCodeModel(model.id) ? named : named + ' · no app tools' }];
  });
  models.sort((a, b) => Number(isFreeModel(a)) - Number(isFreeModel(b)) || Number(b.id === preferred) - Number(a.id === preferred));
  // ChatPane would otherwise take the first listed model, which can be a free one.
  return { models, available: models.length > 0, requireExplicitModelChoice: true };
}

function pickerModels({ row, def, probe }: { row: AgentInventorySummary; def: RuntimeAgentDef; probe?: ModelProbe }) {
  if (def.supportsConcreteModelSelection === false) return { models: [], reasoningOptions: [] };
  const { catalog, defaultModelResolution } = probe ?? {};
  const models = inventoryModels({ row, probe });
  const hasChoices = concreteModelOptions({ models, defaultModelResolution }).length > 0;
  return {
    models,
    ...(catalog && hasChoices ? { modelCatalog: pickerCatalog({ catalog }) } : {}),
    ...(defaultModelResolution?.status === 'resolved' ? { defaultModelResolution } : {}),
  };
}

function pickerAgent({ row, def, probe, providers = [] }: { providers?: string[]; row: AgentInventorySummary; def: RuntimeAgentDef; probe?: ModelProbe }): DesktopAgentSummary {
  return {
    ...row, ...(row.id === 'opencode' ? openCodeModels(probe, providers) : pickerModels({ row, def, probe })),
    ...(row.id === 'antigravity' ? { name: 'Gemini (agy)' } : {}),
    supportsTools: runtimeSupportsExternalTools({ def }),
    ...(def.fullCliAccessNote ? { fullCliAccessNote: def.fullCliAccessNote } : {}),
  };
}

async function detectDesktopAgents({ ports }: { ports: InventoryPorts }) {
  const detectionPorts = {
    defs: desktopDefs,
    resolveLaunch: ports.resolveLaunch,
    probeModels: async ({ def }: { def: RuntimeAgentDef }) => ({ models: def.fallbackModels }),
    supportsTools: () => true,
    orFallback,
  };
  const detected = await Promise.all(desktopDefs.map(async (def) => ({ def, row: await summarizeAgent({ def, ports: detectionPorts }) })));
  return detected.filter(({ row }) => row.available)
    .sort((a, b) => pickerRank(a.row) - pickerRank(b.row) || a.row.name.localeCompare(b.row.name));
}

async function readModels(ports: InventoryPorts, def: RuntimeAgentDef, force: boolean) {
  const probe = (refresh: boolean) => orFallback({
    work: () => ports.probeModels({ def }, { force: refresh }),
    fallback: undefined, step: 'Probe inventory agent models',
  });
  const result = await probe(force);
  const diagnostics = result?.catalog?.diagnostics;
  const transient = !result || diagnostics?.some(({ code }) =>
    code === 'timeout' || code === 'offline' || code === 'malformed-response');
  // A bounded retry can recover a stopped or incomplete CLI listing. Keep the
  // fallback available while retrying and never treat missing auth as transient.
  return transient ? (await probe(true)) ?? result : result;
}

export function bindAgentScan(ports: InventoryPorts): ScanAgents {
  return async ({ rescan, onDetected, selectedAgentId }) => {
    const detected = await detectDesktopAgents({ ports });
    const agents = detected.map(({ row, def }) => pickerAgent({ row, def }));
    onDetected?.(agents.slice());
    const probeAgent = async ({ row, def }: typeof detected[number], index: number) => {
      const probe = await readModels(ports, def, rescan);
      const providers = row.id === 'opencode' ? await ports.providers?.() : undefined;
      agents[index] = pickerAgent({ row, def, probe, providers });
      onDetected?.(agents.slice());
    };
    const preferred = detected.findIndex(({ row }) => row.id === selectedAgentId);
    const first = preferred < 0 ? undefined : probeAgent(detected[preferred]!, preferred);
    await Promise.all([first, ...detected.map((entry, index) => index === preferred ? undefined : probeAgent(entry, index))]);
    return agents;
  };
}

export async function scanSetupEngines({ env, engineId, state }: Pick<NonNullable<Parameters<typeof detectAgents>[1]>, 'env' | 'state'> & {
  engineId?: string;
}): Promise<SetupEngine[]> {
  const defs = desktopDefs.filter(({ id }) => !engineId || engineId === id);
  if (!defs.length) return [];
  const detected = await detectAgents({ agentIds: defs.map(({ id }) => id) }, { env, state, authOnly: {}, preferredAgentIds: engineId ? [engineId] : undefined });
  const byId = new Map(detected.map((agent) => [agent.id, agent]));
  return defs.map(({ id, name, bin: command }) => {
    const agent = byId.get(id);
    if (!agent?.available || !agent.path) return { id, name, command, status: 'missing-cli' };
    return { id, name, command, launchPath: agent.path, status: agent.authStatus ?? 'unknown' };
  });
}
