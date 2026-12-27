import type { LoginViewActions, VaultDialogUi } from '../ports.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { LoginApproval, LoginDecision } from '@difm/contracts';

function Approval({ bridge, request, WorkspaceDialog, useTranslate = useT }: { bridge: LoginViewActions; request: LoginApproval; WorkspaceDialog: VaultDialogUi['WorkspaceDialog']; useTranslate?: typeof useT }) {
  const t = useTranslate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const decide = (decision: LoginDecision) => {
    if (busy) return;
    setBusy(true);
    void bridge.run({ action: 'decide', decision, id: request.id }).catch((error: unknown) => {
      setFailed(!(error instanceof DOMException && error.name === 'AbortError'));
      setBusy(false);
    });
  };
  return <WorkspaceDialog title={t('Allow website sign-in?')} size="small" pending={busy} onClose={() => decide('deny')}>
    <div className="difm-dialog-layout"><div className="difm-dialog-body">
      <p>{t(request.submit ? 'Do It For Me will fill and submit this website login.' : 'Do It For Me will fill this website login.')}</p>
      <p><strong>{request.site}</strong><br />{request.username}</p>
      {failed && <p role="alert">{t('Could not answer the sign-in request.')}</p>}
    </div>
    <footer className="difm-dialog-footer">
      <button className="difm-button" type="button" disabled={busy} onClick={() => decide('deny')}>{t('Deny')}</button>
      <button className="difm-button" type="button" disabled={busy} onClick={() => decide('always')}>{t('Always for this site')}</button>
      <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => decide('once')}>{t('Allow once')}</button>
    </footer></div>
  </WorkspaceDialog>;
}

export function LoginApprovalPrompt({ bridge, WorkspaceDialog }: { bridge?: LoginViewActions; WorkspaceDialog: VaultDialogUi['WorkspaceDialog'] }) {
  const [request, setRequest] = useState<LoginApproval>();
  useEffect(() => {
    if (!bridge) return;
    let current = true;
    const refresh = () => {
      void bridge.run({ action: 'pending' }).then((pending) => { if (current) setRequest(pending[0]); }).catch((error: unknown) => { if (current && !(error instanceof DOMException && error.name === 'AbortError')) setRequest(undefined); });
    };
    refresh();
    const unsubscribe = bridge.onChanged(refresh);
    return () => { current = false; unsubscribe(); };
  }, [bridge]);
  return bridge && request ? <Approval key={request.id} {...{ bridge, request, WorkspaceDialog }} /> : null;
}
