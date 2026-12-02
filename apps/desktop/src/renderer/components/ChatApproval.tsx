import { confirmationTitle } from '../i18n/confirmation-text.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { createChatTransport } from '../chat-transport.ts';

type ApprovalPort = ReturnType<typeof createChatTransport>['approval'];

function ApprovalDialog({ value, answer }: {
  value: NonNullable<ReturnType<ApprovalPort['get']>>; answer: (allow: boolean) => Promise<void>;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const decide = (allow: boolean) => {
    if (busy) return;
    setBusy(true);
    void answer(allow).finally(() => setBusy(false));
  };
  return <dialog ref={dialog} className="difm-library-dialog" aria-labelledby="difm-chat-approval-title"
    onCancel={(event) => { event.preventDefault(); decide(false); }}>
    <h2 id="difm-chat-approval-title">{confirmationTitle(value.title, t)}</h2>
    <p>{t(value.message)}</p>
    <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value.detail}</pre>
    <div>
      <button className="difm-button" type="button" disabled={busy} onClick={() => decide(false)} autoFocus>{t('Decline')}</button>
      <button className="difm-button" type="button" disabled={busy} onClick={() => decide(true)}>{t('Confirm this request')}</button>
    </div>
  </dialog>;
}

export function ChatApproval({ approval }: { approval: ApprovalPort }) {
  const t = useT();
  const pending = useSyncExternalStore(approval.subscribe, approval.get);
  const [error, setError] = useState('');
  if (!pending) return error ? <p role="status">{t(error)}</p> : null;
  return <ApprovalDialog key={pending.exchangeId} value={pending} answer={async (allow) => {
    setError('');
    if (!await approval.answer(pending, allow)) setError('This confirmation is no longer available.');
  }} />;
}
