import { browserAccessInput, browserAccessDetail, browserAccessOptions, type BrowserAccess } from '@difm/contracts';
import { MeetingApproval, isMeetingApproval } from '../composition/meeting.tsx';
import { useT } from '@jini-ai/ui';
import { reportRendererFailure } from '@difm/chat/react';
import { LoginApprovalPrompt } from '../composition/vault-ui.tsx';
import { WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { AssistantAction } from '../../contracts/assistant-context.ts';
import type { LoginsBridge } from '../../contracts/logins.ts';
import type { CommandBridge, CommandUiState } from '../../contracts/commands.ts';
import { invoke } from '../bridge.ts';
import { DownloadNotice } from './DownloadNotice.tsx';
import { stepPageHistory } from '../page-history.ts';
import { reloadPage } from '../page-reload.ts';

function applyNavigation(previous: string | null | undefined, navigation: CommandUiState['navigation']) {
  if (previous !== undefined && navigation && navigation.id !== previous) {
    if ('page' in navigation) location.hash = '/' + navigation.page;
    else if ('reload' in navigation) reloadPage();
    else if (!stepPageHistory(navigation.direction) && navigation.fallbackPage) location.hash = '/' + navigation.fallbackPage;
  }
  return navigation?.id ?? null;
}

function useCommandState(bridge: CommandBridge | undefined, showAssistant: (action: AssistantAction) => void) {
  const [state, setState] = useState<CommandUiState>({ approvals: [], navigation: null });
  const lastAssistant = useRef<string | null | undefined>(undefined);
  const lastNavigation = useRef<string | null | undefined>(undefined);
  const applyAssistant = useEffectEvent(showAssistant);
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
        if (lastAssistant.current !== undefined && assistant && assistant.id !== lastAssistant.current) applyAssistant(assistant.action);
        lastAssistant.current = assistant?.id ?? null;
        lastNavigation.current = applyNavigation(lastNavigation.current, next.navigation);
      }).catch(() => {});
    };
    const unsubscribe = bridge.onChanged({ listener: refresh });
    refresh();
    return () => { active = false; unsubscribe(); };
  }, [bridge]);
  return state;
}

export function CommandPrompts({ bridge, logins, showAssistant, useTHook = useT }: {
  bridge: CommandBridge | undefined; logins?: LoginsBridge; showAssistant: (action: AssistantAction) => void; useTHook?: typeof useT;
}) {
  const { approvals, download } = useCommandState(bridge, showAssistant);
  const proposal = approvals[0];
  return <>
    {/* The queue serves page actions and runs without an inline chat. */}
    {bridge && proposal && <CommandApproval key={proposal.id} proposal={proposal} useTHook={useTHook} />}
    <LoginApprovalPrompt bridge={logins} />
    {bridge && download && <DownloadNotice key={download.id} download={download} />}
  </>;
}

const proposalUnavailable = 'This proposal is no longer available.';

function CommandApproval({ proposal, invokeCommand = invoke, useTHook = useT }: {
  proposal: CommandUiState['approvals'][number]; invokeCommand?: typeof invoke; useTHook?: typeof useT;
}) {
  const t = useTHook();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [browserAccess, setBrowserAccess] = useState(proposal.preview?.browserAccess);
  const answer = async (approved: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await invokeCommand('commands.answer', { id: proposal.id, approved, ...(approved && browserAccess ? { browserAccess } : {}) }); }
    catch (error) {
      reportRendererFailure(error, 'Answer an approval');
      setError(t(proposalUnavailable));
    }
    finally { setBusy(false); }
  };
  return isMeetingApproval(proposal.command)
    ? <MeetingApproval proposal={proposal} error={error} pending={busy} answer={answer} />
    : <DefaultApproval proposal={proposal} error={error} pending={busy} answer={answer} browserAccess={browserAccess} setBrowserAccess={setBrowserAccess} useTHook={useTHook} />;
}

type ApprovalProps = {
  proposal: CommandUiState['approvals'][number]; error: string; pending: boolean; answer: (approved: boolean) => Promise<void>;
};

function DefaultApproval({ proposal, error, pending, answer, browserAccess, setBrowserAccess, useTHook = useT }: ApprovalProps & {
  browserAccess?: BrowserAccess; setBrowserAccess(value: BrowserAccess): void; useTHook?: typeof useT;
}) {
  const t = useTHook();
  const preview = proposal.preview;
  const title = t(preview?.title ?? 'Approve command');
  const confirm = t(preview?.confirmLabel ?? 'Approve');
  const decline = t('Decline');
  const body = <>
    <p>{t(proposal.description)}</p>
    {!preview && <p>{proposal.command}</p>}
    <ApprovalDetails proposal={proposal} t={t} />
    {browserAccess && <label>{t('Browser access')}
      <select value={browserAccess} disabled={pending} onChange={(event) => setBrowserAccess(browserAccessInput.parse(event.currentTarget.value))}>
        {browserAccessOptions.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}
      </select>
      <small>{t(browserAccessDetail(browserAccess, proposal.command, proposal.payload))}</small>
    </label>}
    {error && <p role="alert">{error}</p>}
  </>;
  return <WorkspaceConfirmation title={title} pending={pending} cancelLabel={decline} confirmLabel={confirm}
    onCancel={() => { void answer(false); }} onConfirm={() => answer(true)} body={body} />;
}

function ApprovalDetails({ proposal, t }: { proposal: CommandUiState['approvals'][number]; t: ReturnType<typeof useT> }) {
  const preview = proposal.preview;
  const detail = preview?.detail ?? JSON.stringify(proposal.payload, null, 2);
  const rows = (preview?.rows ?? []).map(({ label, value, translateValue }) => `${t(label)}: ${translateValue ? t(value) : value}`);
  const text = [detail, ...rows].filter(Boolean).join('\n');
  return text ? <pre className="difm-confirm-detail">{text}</pre> : null;
}
