import { readLegacySetting, type AppValues } from './app-values.ts';
import type { DesktopAgentSummary } from '../contracts/bridge.ts';
import { desktopAgentDef, type ScanAgents } from './desktop-agent-inventory.ts';

type Agents = DesktopAgentSummary[];

function cachedAgents({ value }: { value: unknown }): Agents | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((agent) => agent && typeof agent.id === 'string' && desktopAgentDef({ id: agent.id })
    && typeof agent.name === 'string' && agent.available === true && Array.isArray(agent.models)
    && Array.isArray(agent.reasoningOptions));
}

export function startDesktopInventory({ userData, values, scan, publish, additional }: {
  userData: string; values: AppValues; scan: ScanAgents; publish?: (agents: Agents) => void; additional?: () => DesktopAgentSummary | undefined;
}) {
  const key = 'agent-inventory';
  let latest = cachedAgents({ value: readLegacySetting({ values, userData, key }) });
  let resolveDetected!: (agents: Agents) => void;
  const detected = new Promise<Agents>((resolve) => { resolveDetected = resolve; });
  let forced: Promise<Agents> | undefined;

  const withAdditional = (agents: Agents) => {
    const extra = additional?.();
    return extra ? [...agents, extra] : agents;
  };

  function update({ agents }: { agents: Agents }) {
    latest = agents;
    resolveDetected(agents);
    publish?.(withAdditional(agents));
  }

  async function refresh({ rescan }: { rescan: boolean }) {
    const agents = await scan({ rescan, ...(!latest?.length ? { onDetected: (agents: Agents) => update({ agents }) } : {}) });
    update({ agents });
    try { values.set({ key, value: agents }); } catch (error) {
      console.error('[difm] Could not cache the agent inventory', error);
    }
    return agents;
  }

  const startup = refresh({ rescan: false });
  const first = Promise.race([detected, startup]);
  void startup.catch((error: unknown) => console.error('[difm] Could not scan for local agents', error));
  void first.catch(() => {});
  return {
    listAgents: async ({ rescan }: { rescan: boolean }) => {
      if (!rescan) return withAdditional(latest ?? await (forced ?? first));
      forced ??= startup.catch(() => {}).then(() => refresh({ rescan: true })).finally(() => { forced = undefined; });
      return withAdditional(await forced);
    },
    available: () => withAdditional(latest ?? []),
    publish: () => publish?.(withAdditional(latest ?? [])),
    drain: async () => { await Promise.allSettled([startup, forced]); },
  };
}
