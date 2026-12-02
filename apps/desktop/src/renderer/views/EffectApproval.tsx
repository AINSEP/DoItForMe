import { useState } from 'react';
import type { EffectReceipt } from '../../contracts/plugin-pages.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { describeError } from './live-data.ts';
import { PageDialog } from './PageDialog.tsx';

function ReceiptOutcome({ status }: Pick<EffectReceipt, 'status'>) {
  if (status === 'unknown') return <p role="status"><strong>Outcome unknown</strong>. The provider may have accepted the request. This payload is blocked from retry.</p>;
  if (status === 'applied') return <p role="status"><strong>Applied</strong>. The simulated provider acknowledged the request.</p>;
  if (status === 'declined') return <p role="status"><strong>Declined</strong>.</p>;
  return <p>This is a simulated provider. Approving submits the exact payload below once.</p>;
}

export function EffectApproval({ initial, bridge, finish }: {
  initial: EffectReceipt; bridge: ViewsBridge; finish: (receipt: EffectReceipt) => void;
}) {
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
  return <PageDialog title={pending ? 'Approve page action' : 'Page action receipt'} close={close}>
    <ReceiptOutcome status={receipt.status} />
    <dl className="difm-effect-details">
      <dt>Action</dt><dd>{receipt.command}</dd>
      <dt>Operator</dt><dd>{receipt.actor}</dd>
      <dt>Page</dt><dd>{receipt.origin}</dd>
      <dt>Receipt ID</dt><dd>{receipt.id}</dd>
      <dt>Payload digest</dt><dd><code>{receipt.digest}</code></dd>
      <dt>Approval expires</dt><dd>{new Date(receipt.expires).toLocaleTimeString()}</dd>
    </dl>
    <h3>Exact payload</h3>
    <pre>{JSON.stringify(receipt.payload, null, 2)}</pre>
    {error && <p role="alert">{error}</p>}
    <div className="difm-view-controls">
      {pending && <><button type="button" className="difm-button" disabled={busy} onClick={() => void decide(true)}>Approve and run</button>
        <button type="button" className="difm-button" disabled={busy} onClick={() => void decide(false)}>Decline action</button></>}
      <button type="button" className="difm-button" disabled={busy} onClick={close}>Close receipt</button>
    </div>
  </PageDialog>;
}
