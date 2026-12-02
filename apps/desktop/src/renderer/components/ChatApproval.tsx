import { confirmationTitle } from '../i18n/confirmation-text.ts';
import { useT } from '@jini-ai/ui';
import { useState, useSyncExternalStore } from 'react';
import { WorkspaceConfirmation } from './WorkspaceDialog.tsx';
import type { createChatTransport } from '../chat-transport.ts';

type ApprovalPort = ReturnType<typeof createChatTransport>['approval'];

function ApprovalDialog({ value, answer }: {
  value: NonNullable<ReturnType<ApprovalPort['get']>>; answer: (allow: boolean) => Promise<void>;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (allow: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await answer(allow); }
    catch { setError(t('The action could not be completed.')); }
    finally { setBusy(false); }
  };
  return <WorkspaceConfirmation title={confirmationTitle(value.title, t)} pending={busy}
    cancelLabel={t('Decline')} confirmLabel={t('Confirm this request')}
    body={<><p>{t(value.message)}</p><pre className="difm-confirm-detail">{value.detail}</pre>
      {error && <p role="alert">{error}</p>}</>}
    onCancel={() => { void decide(false); }} onConfirm={() => decide(true)} />;
}

export function ChatApproval({ approval }: { approval: ApprovalPort }) {
  const t = useT();
  const pending = useSyncExternalStore(approval.subscribe, approval.get);
  const [error, setError] = useState('');
  if (!pending) return error ? <p role="status">{t(error)}</p> : null;
  return <ApprovalDialog key={pending.exchangeId} value={pending} answer={async (allow) => {
    setError('');
    if (!await approval.answer(pending, allow)) setError(t('This confirmation is no longer available.'));
  }} />;
}
