import { useCallback, useEffect, useRef, useState } from 'react';
import { fastApiId } from '../../contracts/fast-api.ts';
import type { AgentSelection, ChatBridge, DesktopAgentSummary } from '../../contracts/bridge.ts';

const defaultSelection: AgentSelection = { agentId: 'codex' };

export function useAgentPicker({ bridge, agents, loading }: { bridge: ChatBridge; agents: DesktopAgentSummary[]; loading: boolean }) {
  const [selection, setSelection] = useState<AgentSelection>();
  const [saveError, setSaveError] = useState(false);
  const saveSequence = useRef(0);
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

  const fast = agents.find(({ id }) => id === fastApiId);
  const model = selection?.model;
  const removed = !loading && selection?.agentId === fastApiId && (!fast || (model && !fast.models.some(({ id }) => id === model)));
  useEffect(() => {
    if (!removed) return;
    let active = true;
    const sequence = saveSequence.current;
    void bridge.readSelection().then(
      (saved) => { if (active && sequence === saveSequence.current) setSelection(saved ?? defaultSelection); },
      () => { if (active && sequence === saveSequence.current) setSelection(defaultSelection); },
    );
    return () => { active = false; };
  }, [bridge, removed]);

  return { selection: removed ? defaultSelection : selection, changeSelection, saveError };
}
