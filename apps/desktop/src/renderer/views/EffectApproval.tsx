import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { EffectReceipt } from '../../contracts/plugin-pages.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { describeError } from './live-data.ts';
import { PageDialog } from './PageDialog.tsx';

function ReceiptOutcome({ status }: Pick<EffectReceipt, 'status'>) {
  const t = useT();
  if (status === 'unknown') return <p role="status"><strong>{t('Outcome unknown')}</strong>{t('. The provider may have accepted the request. This payload is blocked from retry.')}</p>;
  if (status === 'applied') return <p role="status"><strong>{t('Applied')}</strong>{t('. The simulated provider acknowledged the request.')}</p>;
  if (status === 'declined') return <p role="status"><strong>{t('Declined')}</strong>.</p>;
  return <p>{t('This is a simulated provider. Approving submits the exact payload below once.')}</p>;
}

export function EffectApproval({ initial, bridge, finish }: {
  initial: EffectReceipt; bridge: ViewsBridge; finish: (receipt: EffectReceipt) => void;
}) {
  const t = useT();
  const [receipt, setReceipt] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const decide = async (approve: boolean) => {
    setBusy(true);
    report('');
    try {
      const result = await bridge.request({ type: 'effectDecision', id: receipt.id, digest: receipt.digest, approve });
      setReceipt(result);
    } catch (problem) { report(describeError(problem, 'Could not record your decision.')); }
    finally { setBusy(false); }
  };
  const pending = receipt.status === 'pending';
  const close = () => { if (!busy) finish(receipt); };
  return <PageDialog title={pending ? t('Approve page action') : t('Page action receipt')} close={close}>
    <ReceiptOutcome status={receipt.status} />
    <dl className="difm-effect-details">
      <dt>{t('Action')}</dt><dd>{receipt.command}</dd>
      <dt>{t('Operator')}</dt><dd>{receipt.actor}</dd>
      <dt>{t('Page')}</dt><dd>{receipt.origin}</dd>
      <dt>{t('Receipt ID')}</dt><dd>{receipt.id}</dd>
      <dt>{t('Payload digest')}</dt><dd><code>{receipt.digest}</code></dd>
      <dt>{t('Approval expires')}</dt><dd>{new Date(receipt.expires).toLocaleTimeString()}</dd>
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
