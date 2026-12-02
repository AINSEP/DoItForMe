import { useEffect, useRef, useState } from 'react';
import type { AssistantAction } from '../../contracts/assistant-context.ts';
import type { CommandBridge, CommandUiState } from '../../contracts/commands.ts';

function useCommandState(bridge: CommandBridge | undefined, showAssistant: (action: AssistantAction) => void) {
  const [state, setState] = useState<CommandUiState>({ approvals: [], navigation: null });
  const lastAssistant = useRef<string | null | undefined>(undefined);
  const lastNavigation = useRef<string | null>(null);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void bridge.state().then((next) => {
        if (!active || request !== sequence) return;
        setState(next);
        const assistant = next.assistant;
        if (lastAssistant.current !== undefined && assistant && assistant.id !== lastAssistant.current) showAssistant(assistant.action);
        lastAssistant.current = assistant?.id ?? null;
        if (next.navigation && next.navigation.id !== lastNavigation.current) {
          lastNavigation.current = next.navigation.id;
          location.hash = '/' + next.navigation.page;
        }
      }).catch(() => {});
    };
    const unsubscribe = bridge.onChanged({ listener: refresh });
    refresh();
    return () => { active = false; unsubscribe(); };
  }, [bridge, showAssistant]);
  return state;
}

export function CommandPrompts({ bridge, showAssistant }: { bridge: CommandBridge | undefined; showAssistant: (action: AssistantAction) => void }) {
  const { approvals } = useCommandState(bridge, showAssistant);
  const proposal = approvals[0];
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (proposal && !dialog.current?.open) dialog.current?.showModal();
    if (!proposal) dialog.current?.close();
  }, [proposal]);
  if (!bridge || !proposal) return null;
  const answer = (approved: boolean) => {
    setError('');
    void bridge.answer({ id: proposal.id, approved }).catch(() => setError('This proposal is no longer available.'));
  };
  return <dialog ref={dialog} aria-labelledby="command-approval-title" onCancel={(event) => { event.preventDefault(); answer(false); }}>
    <h2 id="command-approval-title">Approve command</h2>
    <p>{proposal.description}</p>
    <p>{proposal.command} · revision {proposal.revision}</p>
    <pre style={{ maxWidth: 'min(75vw, 55rem)', maxHeight: '50vh', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(proposal.payload, null, 2)}</pre>
    {error && <p role="alert">{error}</p>}
    <button type="button" autoFocus onClick={() => answer(false)}>Decline</button>
    <button type="button" onClick={() => answer(true)}>Approve</button>
  </dialog>;
}
