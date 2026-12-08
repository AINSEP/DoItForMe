import { recordFailureCopy } from './failures.js';
import { useEffect, useRef, useState } from 'react';
import type { DesktopAgentSummary } from '@difm/contracts';
import type { InventoryActions as InventoryBridge } from './chat-actions.js';

interface InventoryState {
  agents: DesktopAgentSummary[];
  loading: boolean;
  error: string | null;
}

export function useAgentInventory({ bridge }: { bridge: InventoryBridge | undefined }) {
  const [inventory, setInventory] = useState<InventoryState>({ agents: [], loading: Boolean(bridge), error: null });
  const rescanning = useRef(false);
  useEffect(() => {
    if (!bridge) return;
    let current = true;
    let updated = false;
    const apply = (agents: DesktopAgentSummary[]) => setInventory({ agents, loading: rescanning.current, error: null });
    const unsubscribe = bridge.onAgentsChanged?.({ listener: (agents) => { updated = true; apply(agents); } });
    void bridge.listAgents().then(
      (agents) => { if (current && !updated) apply(agents); },
      (error: unknown) => {
        if (!current || updated) return;
        const copy = recordFailureCopy(error, 'Could not scan PATH.');
        setInventory(({ agents }) => ({ agents, loading: false, error: copy }));
      },
    );
    return () => { current = false; unsubscribe?.(); };
  }, [bridge]);

  async function rescan() {
    if (!bridge || rescanning.current) return;
    rescanning.current = true;
    setInventory((state) => ({ ...state, loading: true, error: null }));
    try {
      const agents = await bridge.rescanAgents();
      setInventory({ agents, loading: false, error: null });
    } catch (error) {
      const copy = recordFailureCopy(error, 'Could not scan PATH.');
      setInventory(({ agents }) => ({ agents, loading: false, error: copy }));
    } finally {
      rescanning.current = false;
    }
  }

  return { ...inventory, rescan };
}
