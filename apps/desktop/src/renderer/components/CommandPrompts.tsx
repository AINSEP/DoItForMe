import { MeetingApproval, isMeetingApproval } from '../../features/meeting/renderer/index.ts';
import { useT } from '@jini-ai/ui';
import { LoginApprovalPrompt } from '../pages/passwords/LoginApprovalPrompt.tsx';
import { WorkspaceConfirmation } from './WorkspaceDialog.tsx';
import { useEffect, useRef, useState } from 'react';
import type { AssistantAction } from '../../contracts/assistant-context.ts';
import type { LoginsBridge } from '../../contracts/logins.ts';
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

export function CommandPrompts({ bridge, logins, showAssistant }: {
  bridge: CommandBridge | undefined; logins?: LoginsBridge; showAssistant: (action: AssistantAction) => void;
}) {
  const { approvals } = useCommandState(bridge, showAssistant);
  const proposal = approvals[0];
  return <>
    {bridge && proposal && <CommandApproval key={proposal.id} bridge={bridge} proposal={proposal} />}
    <LoginApprovalPrompt bridge={logins} />
  </>;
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
  return isMeetingApproval(proposal.command)
    ? <MeetingApproval proposal={proposal} error={error} pending={busy} answer={answer} />
    : <DefaultApproval proposal={proposal} error={error} pending={busy} answer={answer} />;
}

type ApprovalProps = {
  proposal: CommandUiState['approvals'][number]; error: string; pending: boolean; answer: (approved: boolean) => Promise<void>;
};

function DefaultApproval({ proposal, error, pending, answer }: ApprovalProps) {
  const t = useT();
  const preview = proposal.preview;
  return <WorkspaceConfirmation title={t(preview?.title ?? 'Approve command')} pending={pending}
    cancelLabel={t('Decline')} confirmLabel={t(preview?.confirmLabel ?? 'Approve')}
    onCancel={() => { void answer(false); }} onConfirm={() => answer(true)}
    body={<>
      <p>{t(proposal.description)}</p>
      {!preview && <p>{t('{command} · revision {revision}', { command: proposal.command, revision: proposal.revision })}</p>}
      <ApprovalDetails proposal={proposal} />
      {error && <p role="alert">{error}</p>}
    </>} />;
}

function ApprovalDetails({ proposal }: { proposal: CommandUiState['approvals'][number] }) {
  const detail = proposal.preview?.detail ?? JSON.stringify(proposal.payload, null, 2);
  return detail ? <pre className="difm-confirm-detail">{detail}</pre> : null;
}
