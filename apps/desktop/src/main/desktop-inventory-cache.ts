import path from 'node:path';
import { createDurableJsonFile, createNodeDurableJsonPorts } from '@jini-ai/platform/fs/durable-json';
import type { DesktopAgentSummary } from '../contracts/bridge.ts';
import { desktopAgentDef, type ScanAgents } from './desktop-agent-inventory.ts';

type Agents = DesktopAgentSummary[];

function cachedAgents({ value }: { value: unknown }): Agents | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((agent) => agent && typeof agent.id === 'string' && desktopAgentDef({ id: agent.id })
    && typeof agent.name === 'string' && agent.available === true && Array.isArray(agent.models)
    && Array.isArray(agent.reasoningOptions));
}

export function startDesktopInventory({ userData, scan, publish }: {
  userData: string; scan: ScanAgents; publish?: (agents: Agents) => void;
}) {
  const file = createDurableJsonFile({
    ...createNodeDurableJsonPorts({}),
    filePath: path.join(userData, 'chats', 'agent-inventory.json'),
    notices: { prefix: 'difm-chat', lockTimeout: () => 'Could not lock the agent inventory file.' },
  });
  const stored = file.read({});
  let latest = stored.state === 'ok' ? cachedAgents({ value: stored.value }) : undefined;
  let resolveDetected!: (agents: Agents) => void;
  const detected = new Promise<Agents>((resolve) => { resolveDetected = resolve; });
  let forced: Promise<Agents> | undefined;

  function update({ agents }: { agents: Agents }) {
    latest = agents;
    resolveDetected(agents);
    publish?.(agents);
  }

  async function refresh({ rescan }: { rescan: boolean }) {
    const agents = await scan({ rescan, ...(!latest?.length ? { onDetected: (agents: Agents) => update({ agents }) } : {}) });
    update({ agents });
    try { file.write({ value: agents }); } catch (error) {
      console.error('[difm] Could not cache the agent inventory', error);
    }
    return agents;
  }

  const startup = refresh({ rescan: false });
  const first = Promise.race([detected, startup]);
  void startup.catch((error: unknown) => console.error('[difm] Could not scan for local agents', error));
  void first.catch(() => {});
  return {
    listAgents: ({ rescan }: { rescan: boolean }) => {
      if (!rescan) return latest ? Promise.resolve(latest) : forced ?? first;
      forced ??= startup.catch(() => {}).then(() => refresh({ rescan: true })).finally(() => { forced = undefined; });
      return forced;
    },
    drain: async () => { await Promise.allSettled([startup, forced]); },
  };
}
