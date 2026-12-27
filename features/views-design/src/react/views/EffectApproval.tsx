import { operationError } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { useState } from 'react';
import type { EffectReceipt } from '@difm/contracts';
import type { PageDialog as Dialog } from '../types.ts';

function ReceiptOutcome({ t, status }: Pick<EffectReceipt, 'status'> & { t: Translate }) {
  if (status === 'unknown') return <p role="status"><strong>{t('Outcome unknown')}</strong>{t('. The provider may have accepted the request. This payload is blocked from retry.')}</p>;
  if (status === 'applied') return <p role="status"><strong>{t('Applied')}</strong>{t('. The simulated provider acknowledged the request.')}</p>;
  if (status === 'declined') return <p role="status"><strong>{t('Declined')}</strong>.</p>;
  return <p>{t('This is a simulated provider. Approving submits the exact payload below once.')}</p>;
}

export function EffectApproval({ t, locale, PageDialog, initial, decideEffect, finish }: { t: Translate; locale: string; PageDialog: Dialog;
  initial: EffectReceipt; decideEffect: (input: { id: string; digest: string; approve: boolean }) => Promise<EffectReceipt>; finish: (receipt: EffectReceipt) => void;
}) {
  const [receipt, setReceipt] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const decide = async (approve: boolean) => {
    setBusy(true);
    report('');
    try {
      const result = await decideEffect({ id: receipt.id, digest: receipt.digest, approve });
      setReceipt(result);
    } catch (problem) { report(operationError({ error: problem, fallback: 'Could not record your decision.' })); }
    finally { setBusy(false); }
  };
  const pending = receipt.status === 'pending';
  const close = () => { if (!busy) finish(receipt); };
  return <PageDialog title={pending ? t('Approve page action') : t('Page action receipt')} close={close}>
    <ReceiptOutcome t={t} status={receipt.status} />
    <dl className="difm-effect-details">
      <dt>{t('Action')}</dt><dd>{receipt.command}</dd>
      <dt>{t('Operator')}</dt><dd>{receipt.actor}</dd>
      <dt>{t('Page')}</dt><dd>{receipt.origin}</dd>
      <dt>{t('Receipt ID')}</dt><dd>{receipt.id}</dd>
      <dt>{t('Payload digest')}</dt><dd><code>{receipt.digest}</code></dd>
      <dt>{t('Approval expires')}</dt><dd>{new Date(receipt.expires).toLocaleTimeString(locale)}</dd>
    </dl>
    <h3>{t('Exact payload')}</h3>
    <pre>{JSON.stringify(receipt.payload, null, 2)}</pre>
    {error && <p role="alert">{error}</p>}
    <div className="difm-view-controls">
      {pending && <><button type="button" className="difm-button" disabled={busy} onClick={() => void decide(true)}>{t('Approve and run')}</button>
        <button type="button" className="difm-button" disabled={busy} onClick={() => void decide(false)}>{t('Decline action')}</button></>}
      <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Close receipt')}</button>
    </div>
  </PageDialog>;
}
