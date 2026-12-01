import { AGENT_DEFS, runtimeSupportsExternalTools, type ProbedAgentModels } from '@jini-ai/agent-runtime';
import { createAgentInventory, type AgentRuntimePorts } from '@jini-ai/agent-runtime/inventory';
import { concreteModelOptions } from '@jini-ai/agent-runtime/model-selection';
import type { RuntimeAgentDef } from '@jini-ai/core/contracts/agents';
import type { AgentInventorySummary } from '@jini-ai/core/contracts/agents/inventory';
import { orFallback } from '@jini-ai/core/errors/idioms';
import { isAgentExecutorSupported } from '@jini-ai/daemon';
import type { DesktopAgentSummary } from '../contracts/bridge.ts';

const mainAgents = ['claude', 'codex', 'opencode'];
const excludedAgents = new Set(['pi', 'hermes']);

type ModelProbe = Pick<ProbedAgentModels, 'models' | 'catalog' | 'defaultModelResolution'>;
type InventoryPorts = Pick<AgentRuntimePorts, 'resolveLaunch'> & {
  probeModels: (input: { def: RuntimeAgentDef }, options?: { force: boolean }) => Promise<ModelProbe>;
};

function pickerRank({ id }: { id: string }) {
  const rank = mainAgents.indexOf(id);
  return rank === -1 ? mainAgents.length : rank;
}

const desktopDefs = AGENT_DEFS.filter((def) => !excludedAgents.has(def.id) && isAgentExecutorSupported({ def }));
const defsById = new Map(desktopDefs.map((def) => [def.id, def]));

export function desktopAgentDef({ id }: { id: string }): RuntimeAgentDef | undefined {
  return defsById.get(id);
}

function pickerCatalog({ catalog }: { catalog: NonNullable<ModelProbe['catalog']> }) {
  const { source, freshness, fetchedAt, expiresAt, coverage, launchFingerprint } = catalog;
  return { source, freshness, fetchedAt, expiresAt, coverage, launchFingerprint };
}

function pickerModels({ row, def, probe }: { row: AgentInventorySummary; def: RuntimeAgentDef; probe?: ModelProbe }) {
  if (def.supportsConcreteModelSelection === false) return { models: [], reasoningOptions: [] };
  const { catalog, defaultModelResolution } = probe ?? {};
  const models = catalog?.models.map(({ id, label, reasoning, identityKind, resolvedId }) => ({
    id, label, identityKind,
    ...(reasoning === undefined ? {} : { reasoning }),
    ...(resolvedId === undefined ? {} : { resolvedId }),
  })) ?? row.models;
  const hasChoices = concreteModelOptions({ models, defaultModelResolution }).length > 0;
  return {
    models,
    ...(catalog && hasChoices ? { modelCatalog: pickerCatalog({ catalog }) } : {}),
    ...(defaultModelResolution?.status === 'resolved' ? { defaultModelResolution } : {}),
  };
}

async function scanDesktopInventory({ ports, rescan }: { ports: InventoryPorts; rescan: boolean }) {
  const models = new Map<string, ModelProbe>();
  const inventory = createAgentInventory({
    defs: desktopDefs,
    resolveLaunch: ports.resolveLaunch,
    probeModels: async ({ def }) => {
      const result = await ports.probeModels({ def }, { force: rescan });
      models.set(def.id, result);
      return result;
    },
    // Jini uses this port to filter the catalog. DIFM also offers text-only engines.
    supportsTools: () => true,
    orFallback,
  });
  const rows = await inventory({ rescan });
  return rows.flatMap((row) => {
    const def = desktopAgentDef({ id: row.id });
    if (!row.available || !def) return [];
    return [{
      ...row, ...pickerModels({ row, def, probe: models.get(row.id) }),
      supportsTools: runtimeSupportsExternalTools({ def }),
      ...(def.fullCliAccessNote ? { fullCliAccessNote: def.fullCliAccessNote } : {}),
    }];
  }).sort((a, b) => pickerRank(a) - pickerRank(b) || a.name.localeCompare(b.name));
}

export function createDesktopInventory(ports: InventoryPorts) {
  let cached: Promise<DesktopAgentSummary[]> | undefined;
  return ({ rescan }: { rescan: boolean }) => {
    if (!rescan && cached) return cached;
    const pending = scanDesktopInventory({ ports, rescan });
    cached = pending;
    void pending.catch(() => { if (cached === pending) cached = undefined; });
    return pending;
  };
}
