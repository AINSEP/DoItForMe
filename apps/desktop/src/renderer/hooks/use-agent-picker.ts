import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentSelection, ChatBridge } from '../../contracts/bridge.ts';

const defaultSelection: AgentSelection = { agentId: 'codex' };

export function useAgentPicker({ bridge }: { bridge: ChatBridge }) {
  const [selection, setSelection] = useState<AgentSelection>();
  const [saveError, setSaveError] = useState(false);
  const saveSequence = useRef(0);
  const runtimeAccess = useMemo(() => ({
    listAgents: () => bridge.listAgents(),
    rescanAgents: () => bridge.rescanAgents(),
    daemonOnline: async () => true,
  }), [bridge]);

  useEffect(() => {
    let active = true;
    void bridge.readSelection().then(
      (saved) => { if (active) setSelection(saved ?? defaultSelection); },
      () => { if (active) setSelection(defaultSelection); },
    );
    return () => { active = false; };
  }, [bridge]);

  const changeSelection = useCallback((next: AgentSelection) => {
    if (!next.agentId) return;
    setSelection(next);
    setSaveError(false);
    const sequence = ++saveSequence.current;
    void bridge.saveSelection(next).catch(() => {
      if (sequence === saveSequence.current) setSaveError(true);
    });
  }, [bridge]);

  return { selection, changeSelection, runtimeAccess, saveError };
}
