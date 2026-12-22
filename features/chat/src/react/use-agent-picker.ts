import { providerSelection, unchosenSelection } from '../core/open-code.js';
import { reportRendererFailure } from './failures.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fastApiId } from '@difm/contracts';
import { defaultAgentSelection, type AgentSelection, type DesktopAgentSummary } from '@difm/contracts';

import type { SelectionActions } from './chat-actions.js';

export function useAgentPicker({ bridge, agents, loading }: { bridge: SelectionActions; agents: DesktopAgentSummary[]; loading: boolean }) {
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
      void bridge.read().then(apply, () => apply(null));
    };
    const unsubscribe = bridge.onChanged?.({ listener: refresh });
    refresh();
    return () => { active = false; unsubscribe?.(); };
  }, [bridge]);

  const changeSelection = useCallback((next: AgentSelection) => {
    if (!next.agentId) return;
    const resolved = providerSelection(next, agents);
    const shown = resolved ?? unchosenSelection(next, agents);
    if (!shown) { setSaveError(true); return; }
    setSelection(shown); setSaveError(false);
    const sequence = ++saveSequence.current;
    if (!resolved) return; // OpenCode with no model is not a choice yet. Save it once a model is picked.
    void bridge.save(resolved).catch((error: unknown) => {
      reportRendererFailure(error, 'Save the chat engine selection');
      if (sequence === saveSequence.current) setSaveError(true);
    });
  }, [agents, bridge]);

  const fast = agents.find(({ id }) => id === fastApiId);
  const model = selection?.model;
  const removed = !loading && selection?.agentId === fastApiId && (!fast || (model && !fast.models.some(({ id }) => id === model)));
  useEffect(() => {
    if (!removed) return;
    let active = true;
    const sequence = saveSequence.current;
    void bridge.read().then(
      (saved) => { if (active && sequence === saveSequence.current) setSelection(saved ?? defaultAgentSelection); },
      () => { if (active && sequence === saveSequence.current) setSelection(defaultAgentSelection); },
    );
    return () => { active = false; };
  }, [bridge, removed]);

  return { selection: removed ? defaultAgentSelection : selection, changeSelection, saveError };
}
