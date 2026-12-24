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
  const { title, confirm } = cardWords(proposal);
  const decline = t('Decline');
  const body = <>
    <p>{t(proposal.description)}</p>
    {!proposal.preview && !proposal.copy && <p>{proposal.command}</p>}
    <ApprovalDetails proposal={proposal} t={t} />
    {browserAccess && <label>{t('Browser access')}
      <select value={browserAccess} disabled={pending} onChange={(event) => setBrowserAccess(browserAccessInput.parse(event.currentTarget.value))}>
        {browserAccessOptions.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}
      </select>
      <small>{t(browserAccessDetail(browserAccess, proposal.command, proposal.payload))}</small>
    </label>}
    {error && <p role="alert">{error}</p>}
  </>;
  return <WorkspaceConfirmation title={t(title)} pending={pending} cancelLabel={decline} confirmLabel={t(confirm)}
    onCancel={() => { void answer(false); }} onConfirm={() => answer(true)} body={body} />;
}

/** A preview's words are about this very input, so they win over the command's general ones. */
function cardWords({ preview, copy }: CommandUiState['approvals'][number]) {
  return { title: preview?.title ?? copy?.title ?? 'Approve command', confirm: preview?.confirmLabel ?? copy?.actionVerb ?? 'Approve' };
}

type Line = { label: string; value: string; quiet?: boolean };

/** `dependencyIds` reads as "Dependency ids". The value stays exactly what will be sent. */
function payloadLine([key, value]: [string, unknown]): Line {
  const words = key.replace(/([a-z\d])([A-Z])/gu, '$1 $2').replace(/[_-]+/gu, ' ').toLowerCase();
  return { label: words.charAt(0).toUpperCase() + words.slice(1),
    value: lineValue(value) };
}

const plain = (value: unknown) => ['string', 'number', 'boolean'].includes(typeof value);

/** Lists of plain values read one per line; anything nested keeps its structure. */
function lineValue(value: unknown) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length && value.every(plain)) return value.join(', ');
  return JSON.stringify(value, null, 2);
}

/** A card with no preview still shows everything that will run, one field per line. */
function payloadLines(payload: unknown): Line[] {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) return Object.entries(payload).map(payloadLine);
  return payload === undefined ? [] : [{ label: '', value: JSON.stringify(payload, null, 2) }];
}

function approvalLines(preview: CommandUiState['approvals'][number]['preview'], payload: unknown, t: ReturnType<typeof useT>): Line[] {
  if (!preview) return payloadLines(payload);
  return (preview.rows ?? []).map(({ label, value, translateValue, quiet }) => ({ label: t(label), value: translateValue ? t(value) : value, quiet }));
}

/** A description list, so a line break inside a value stays in its own cell and cannot pose as another field. */
function ApprovalDetails({ proposal, t }: { proposal: CommandUiState['approvals'][number]; t: ReturnType<typeof useT> }) {
  const detail = proposal.preview?.detail;
  const lines = approvalLines(proposal.preview, proposal.payload, t);
  if (!detail && !lines.length) return null;
  return <div className="difm-confirm-detail">
    {detail && <p className="difm-confirm-text">{detail}</p>}
    {lines.length > 0 && <dl className="difm-confirm-rows">
      {lines.map(({ label, value, quiet }, index) => <div key={index} className={quiet ? 'difm-confirm-row is-quiet' : 'difm-confirm-row'}>
        {label && <dt>{label}</dt>}<dd>{value}</dd>
      </div>)}
    </dl>}
  </div>;
}
