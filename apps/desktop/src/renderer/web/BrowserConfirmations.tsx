import { useT } from '@jini-ai/ui';
import { useSyncExternalStore } from 'react';
import { WorkspaceConfirmation } from '../components/WorkspaceDialog.tsx';
import { browserConfirmations } from './browser-confirmations.ts';

export function BrowserConfirmations() {
  const t = useT();
  const request = useSyncExternalStore(browserConfirmations.subscribe, browserConfirmations.current);
  if (!request) return null;
  const { id, action } = request;
  return <WorkspaceConfirmation key={id} title={t(action.title ?? 'Confirm action')}
    confirmLabel={t(action.accept)} cancelLabel={t(action.cancel ?? 'Cancel')}
    body={<><p>{t(action.message)}</p>{action.detail && <p>{t(action.detail)}</p>}</>}
    onCancel={() => browserConfirmations.answer(id, false)}
    onConfirm={() => browserConfirmations.answer(id, true)} />;
}
