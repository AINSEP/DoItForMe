import { useState } from 'react';
import { useT, useToastAutoDismiss } from '@jini-ai/ui';
import { invoke } from '../bridge.ts';
import type { CommandUiState } from '../../contracts/commands.ts';
import { operationError } from '@difm/contracts';

export function DownloadNotice({ download, invokeCommand = invoke, useTranslate = useT, useAutoDismiss = useToastAutoDismiss }: {
  invokeCommand?: typeof invoke; download: NonNullable<CommandUiState['download']>; useTranslate?: typeof useT; useAutoDismiss?: typeof useToastAutoDismiss;
}) {
  const t = useTranslate();
  const [visible, setVisible] = useState(true);
  const [error, setError] = useState('');
  const { fireDismiss } = useAutoDismiss({
    message: 'Download saved', effectiveTtl: 18_000, onDismiss: visible ? () => setVisible(false) : undefined,
  });
  if (!visible) return null;
  return <aside className="difm-download-notice">
    <div role="status">{t('Download saved')}<div className="difm-download-path">{download.path}</div></div>
    <button className="difm-button" type="button" onClick={() => {
      void invokeCommand('files.open_download_folder', { id: download.id }).then(
        fireDismiss, (reason: unknown) => setError(operationError({ error: reason, fallback: 'The download folder is unavailable.' })));
    }}>{t('Open folder')}</button>
    {error && <p role="alert">{t(error)}</p>}
  </aside>;
}
