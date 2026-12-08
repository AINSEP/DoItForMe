import type { ChatAppValues } from '@difm/contracts';
import type { DesktopAgentSummary } from '@difm/contracts';
import { desktopAgentDef, type ScanAgents } from './desktop-agent-inventory.ts';

type Agents = DesktopAgentSummary[];

function cachedAgents({ value }: { value: unknown }): Agents | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((agent) => agent && typeof agent.id === 'string' && desktopAgentDef({ id: agent.id })
    && typeof agent.name === 'string' && agent.available === true && Array.isArray(agent.models)
    && Array.isArray(agent.reasoningOptions));
}

export function startDesktopInventory({ readLegacy, values, scan, publish, additional, report }: {
  readLegacy: (key: 'agent-selection' | 'agent-inventory') => unknown; values: ChatAppValues; scan: ScanAgents; publish?: (agents: Agents) => void; additional?: () => DesktopAgentSummary | undefined; report?: import('@difm/contracts').ChatFailureReporter;
}) {
  const key = 'agent-inventory';
  let latest = cachedAgents({ value: readLegacy(key) });
  let forced: Promise<Agents> | undefined;
  let scanned: Agents | undefined;

  const withAdditional = (agents: Agents) => {
    const extra = additional?.();
    return extra ? [...agents, extra] : agents;
  };

  function update({ agents }: { agents: Agents }) {
    latest = agents;
    publish?.(withAdditional(agents));
  }

  async function refresh({ rescan }: { rescan: boolean }) {
    let open = true;
    const onDetected = (agents: Agents) => { if (open) update({ agents }); };
    const agents = await scan({ rescan, onDetected }).finally(() => { open = false; });
    scanned = agents;
    update({ agents });
    try { values.set({ key, value: agents }); } catch (error) {
      report?.({ operation: 'chat.inventory.cache', error });
    }
    return agents;
  }

  const startup = refresh({ rescan: false }).catch((error: unknown) => {
    report?.({ operation: 'chat.inventory.scan', error });
    return refresh({ rescan: true });
  });
  void startup.catch((error: unknown) => report?.({ operation: 'chat.inventory.scan', error }));
  const modelsReady = () => forced ?? (scanned ? Promise.resolve(scanned) : startup);
  return {
    modelsReady,
    listAgents: async ({ rescan }: { rescan: boolean }) => {
      if (!rescan) return withAdditional(await modelsReady());
      forced ??= startup.then(() => undefined, () => undefined).then(() => refresh({ rescan: true })).finally(() => { forced = undefined; });
      return withAdditional(await forced);
    },
    available: () => withAdditional(latest ?? []),
    publish: () => publish?.(withAdditional(latest ?? [])),
    drain: async () => { await Promise.allSettled([startup, forced]); },
  };
}
