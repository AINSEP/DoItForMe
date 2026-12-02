import { useT } from '@jini-ai/ui';
import { WorkspaceConfirmation } from './WorkspaceDialog.tsx';
import { useEffect, useRef, useState } from 'react';
import type { CommandBridge, CommandUiState } from '../../contracts/commands.ts';

function useCommandState(bridge: CommandBridge | undefined) {
  const [state, setState] = useState<CommandUiState>({ approvals: [], navigation: null });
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
        if (next.navigation && next.navigation.id !== lastNavigation.current) {
          lastNavigation.current = next.navigation.id;
          location.hash = '/' + next.navigation.page;
        }
      }).catch(() => {});
    };
    const unsubscribe = bridge.onChanged({ listener: refresh });
    refresh();
    return () => { active = false; unsubscribe(); };
  }, [bridge]);
  return state;
}

export function CommandPrompts({ bridge }: { bridge: CommandBridge | undefined }) {
  const { approvals } = useCommandState(bridge);
  const proposal = approvals[0];
  if (!bridge || !proposal) return null;
  return <CommandApproval key={proposal.id} bridge={bridge} proposal={proposal} />;
}

function CommandApproval({ bridge, proposal }: { bridge: CommandBridge; proposal: CommandUiState['approvals'][number] }) {
  const t = useT();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const answer = async (approved: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await bridge.answer({ id: proposal.id, approved }); }
    catch { setError(t('This proposal is no longer available.')); }
    finally { setBusy(false); }
  };
  return <WorkspaceConfirmation title={t('Approve command')} pending={busy}
    cancelLabel={t('Decline')} confirmLabel={t('Approve')}
    onCancel={() => { void answer(false); }} onConfirm={() => answer(true)}
    body={<>
      <p>{proposal.description}</p>
      <p>{t('{command} · revision {revision}', { command: proposal.command, revision: proposal.revision })}</p>
      <pre className="difm-confirm-detail">{JSON.stringify(proposal.payload, null, 2)}</pre>
      {error && <p role="alert">{error}</p>}
    </>} />;
}
