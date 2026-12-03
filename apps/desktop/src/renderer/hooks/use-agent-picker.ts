import { useCallback, useEffect, useRef, useState } from 'react';
import { fastApiId } from '../../contracts/fast-api.ts';
import { defaultAgentSelection, type AgentSelection, type ChatBridge, type DesktopAgentSummary } from '../../contracts/bridge.ts';

export function useAgentPicker({ bridge, agents, loading }: { bridge: ChatBridge; agents: DesktopAgentSummary[]; loading: boolean }) {
  const [selection, setSelection] = useState<AgentSelection>();
  const [saveError, setSaveError] = useState(false);
  const saveSequence = useRef(0);
  useEffect(() => {
    let active = true;
    let generation = 0;
    const refresh = () => {
      const sequence = saveSequence.current;
      const request = ++generation;
      const apply = (saved: AgentSelection | null) => {
        if (active && sequence === saveSequence.current && request === generation) setSelection(saved ?? defaultAgentSelection);
      };
      void bridge.readSelection().then(apply, () => apply(null));
    };
    const unsubscribe = bridge.onSelectionChanged?.({ listener: refresh });
    refresh();
    return () => { active = false; unsubscribe?.(); };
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

  const fast = agents.find(({ id }) => id === fastApiId);
  const model = selection?.model;
  const removed = !loading && selection?.agentId === fastApiId && (!fast || (model && !fast.models.some(({ id }) => id === model)));
  useEffect(() => {
    if (!removed) return;
    let active = true;
    const sequence = saveSequence.current;
    void bridge.readSelection().then(
      (saved) => { if (active && sequence === saveSequence.current) setSelection(saved ?? defaultAgentSelection); },
      () => { if (active && sequence === saveSequence.current) setSelection(defaultAgentSelection); },
    );
    return () => { active = false; };
  }, [bridge, removed]);

  return { selection: removed ? defaultAgentSelection : selection, changeSelection, saveError };
}
