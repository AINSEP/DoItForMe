import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultAgentSelection, type AgentSelection, type ChatBridge } from '../../contracts/bridge.ts';

export function useAgentPicker({ bridge }: { bridge: ChatBridge }) {
  const [selection, setSelection] = useState<AgentSelection>();
  const [saveError, setSaveError] = useState(false);
  const saveSequence = useRef(0);
  useEffect(() => {
    let active = true;
    void bridge.readSelection().then(
      (saved) => { if (active) setSelection(saved ?? defaultAgentSelection); },
      () => { if (active) setSelection(defaultAgentSelection); },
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

  return { selection, changeSelection, saveError };
}
