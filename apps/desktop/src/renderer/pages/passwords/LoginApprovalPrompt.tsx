import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { LoginApproval, LoginDecision, LoginsBridge } from '../../../contracts/logins.ts';
import { WorkspaceDialog } from '../../components/WorkspaceDialog.tsx';

function Approval({ bridge, request }: { bridge: LoginsBridge; request: LoginApproval }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const decide = (decision: LoginDecision) => {
    if (busy) return;
    setBusy(true);
    void bridge.request({ action: 'decide', decision, id: request.id }).catch(() => {
      setFailed(true);
      setBusy(false);
    });
  };
  return <WorkspaceDialog title={t('Allow website sign-in?')} size="small" pending={busy} onClose={() => decide('deny')}>
    <div className="difm-dialog-body">
      <p>{t(request.submit ? 'Do It For Me will fill and submit this website login.' : 'Do It For Me will fill this website login.')}</p>
      <p><strong>{request.site}</strong><br />{request.username}</p>
      {failed && <p role="alert">{t('Could not answer the sign-in request.')}</p>}
    </div>
    <footer className="difm-dialog-footer">
      <button className="difm-button" type="button" disabled={busy} onClick={() => decide('deny')}>{t('Deny')}</button>
      <button className="difm-button" type="button" disabled={busy} onClick={() => decide('always')}>{t('Always for this site')}</button>
      <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => decide('once')}>{t('Allow once')}</button>
    </footer>
  </WorkspaceDialog>;
}

export function LoginApprovalPrompt({ bridge }: { bridge?: LoginsBridge }) {
  const [request, setRequest] = useState<LoginApproval>();
  useEffect(() => {
    if (!bridge) return;
    let current = true;
    const refresh = () => {
      void bridge.request({ action: 'pending' }).then((pending) => { if (current) setRequest(pending[0]); }).catch(() => {});
    };
    refresh();
    const unsubscribe = bridge.subscribe(refresh);
    return () => { current = false; unsubscribe(); };
  }, [bridge]);
  return bridge && request ? <Approval key={request.id} {...{ bridge, request }} /> : null;
}
