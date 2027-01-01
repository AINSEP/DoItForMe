import { setTimeout as delay } from 'node:timers/promises';
import { fastApiId, type ChatAppValues } from '@difm/contracts';
import type { DesktopAgentSummary } from '@difm/contracts';
import { desktopAgentDef, type ScanAgents } from './desktop-agent-inventory.ts';

import { readAgentSelection } from './desktop-agent-selection.ts';

type Agents = DesktopAgentSummary[];

// Quit waits for a running scan, but a hung agent CLI must not hold it open.
const defaultDrainLimitMs = 2000;

function cachedAgents({ value }: { value: unknown }): Agents | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((agent) => agent && typeof agent.id === 'string' && desktopAgentDef({ id: agent.id })
    && typeof agent.name === 'string' && agent.available === true && Array.isArray(agent.models)
    && Array.isArray(agent.reasoningOptions));
}

async function settledWithin({ work, limitMs }: { work: unknown[]; limitMs: number }) {
  const limit = new AbortController();
  return Promise.race([
    Promise.allSettled(work).then(() => { limit.abort(); return true; }),
    delay(limitMs, false, { signal: limit.signal }).catch((error: unknown) => {
      // The scan finished first, so the timer was cancelled on purpose. Anything else is a real failure.
      if (!limit.signal.aborted) throw error;
      return true;
    }),
  ]);
}

// Keep the person's pick available even before (or without) a live CLI catalog.
// Overlay it at read time so it never becomes part of the discovered list.
function withSelection(agents: Agents, input: unknown) {
  const selection = readAgentSelection({ input });
  const id = selection?.model;
  if (!id || selection.agentId !== 'codex') return agents;
  return agents.map((agent) => {
    if (agent.id !== selection.agentId || agent.models.some((model) => model.id === id)) return agent;
    return { ...agent, models: [...agent.models, { id, label: id }] };
  });
}

type InventoryPorts = {
  readLegacy: (key: 'agent-selection' | 'agent-inventory') => unknown; values: ChatAppValues; scan: ScanAgents; publish?: (agents: Agents) => void; additional?: (selected?: string) => Promise<DesktopAgentSummary | undefined>; report?: import('@difm/contracts').ChatFailureReporter; drainLimitMs?: number;
};

function inventoryView({ additional, readLegacy, publish, report }: InventoryPorts, current: () => Agents, stopped: () => boolean) {
  let extra: DesktopAgentSummary | undefined;
  let pending: Promise<void> | undefined;
  function loadAdditional() {
    extra = undefined;
    if (!additional) return;
    const selected = readAgentSelection({ input: readLegacy('agent-selection') });
    const work = additional(selected?.agentId === fastApiId ? selected.model : undefined).then((agent) => {
      // A key change can supersede a slower response for the previous key.
      if (pending !== work || stopped()) return;
      extra = agent;
      publish?.(withAdditional(current()));
    }, (error: unknown) => {
      if (error instanceof Error) report?.({ operation: 'chat.inventory.scan', error: new Error('Could not list provider models.') });
    });
    pending = work;
    return work;
  }
  const withAdditional = (agents: Agents) => {
    return withSelection(extra ? [...agents, extra] : agents, readLegacy('agent-selection'));
  };
  return { withAdditional, loadAdditional, pending: () => pending };
}

export function startDesktopInventory(ports: InventoryPorts) {
  const { readLegacy, values, scan, publish, report, drainLimitMs = defaultDrainLimitMs } = ports;
  const key = 'agent-inventory';
  // A stored model list cannot tell us whether the provider key is still present.
  let latest = cachedAgents({ value: readLegacy(key) })?.filter(({ id }) => id !== 'opencode');
  let generation = 0;
  let forced: Promise<Agents> | undefined;
  let scanned: Agents | undefined;
  let abandoned = false;
  const { withAdditional, loadAdditional, pending } = inventoryView(ports, () => latest ?? [], () => abandoned);
  function update({ agents }: { agents: Agents }, persist = false) {
    latest = agents;
    publish?.(withAdditional(agents));
    if (!persist) return;
    try { values.set({ key, value: agents }); } catch (error) {
      report?.({ operation: 'chat.inventory.cache', error });
    }
  }

  async function refresh({ rescan }: { rescan: boolean }) {
    const started = generation;
    let open = true;
    const onDetected = (agents: Agents) => { if (open && !abandoned && started === generation) update({ agents }); };
    const agents = await scan({ rescan, onDetected, selectedAgentId: readAgentSelection({ input: readLegacy('agent-selection') })?.agentId }).finally(() => { open = false; });
    if (started !== generation) return latest ?? [];
    scanned = agents;
    // Storage closes after an abandoned scan's quit, so its late result is dropped.
    if (abandoned) return agents;
    update({ agents }, true);
    return agents;
  }

  void loadAdditional();
  const startup = refresh({ rescan: false }).catch((error: unknown) => {
    report?.({ operation: 'chat.inventory.scan', error });
    return refresh({ rescan: true });
  });
  void startup.catch((error: unknown) => report?.({ operation: 'chat.inventory.scan', error }));
  const modelsReady = () => forced ?? (scanned ? Promise.resolve(scanned) : startup);
  return {
    modelsReady,
    listAgents: async ({ rescan }: { rescan: boolean }) => {
      if (rescan) {
        void loadAdditional();
        const started = generation;
        forced ??= startup.then(() => undefined, () => undefined).then(() => refresh({ rescan: true })).finally(() => { if (started === generation) forced = undefined; });
      }
      const agents = await modelsReady();
      await pending();
      return withAdditional(scanned ?? agents);
    },
    available: () => withAdditional(latest ?? []),
    publish: () => {
      // A key change supersedes even an in-flight rescan. Drop the previous catalog before probing.
      const started = ++generation;
      scanned = latest?.filter(({ id }) => id !== 'opencode') ?? [];
      void loadAdditional();
      update({ agents: scanned }, true);
      forced = (forced ?? startup).then(() => undefined, () => undefined)
        .then(() => started === generation ? refresh({ rescan: true }) : latest ?? [])
        .finally(() => { if (started === generation) forced = undefined; });
      void forced.catch((error: unknown) => report?.({ operation: 'chat.inventory.scan', error }));
    },
    drain: async () => { if (!await settledWithin({ work: [startup, forced, pending()], limitMs: drainLimitMs })) abandoned = true; },
  };
}
