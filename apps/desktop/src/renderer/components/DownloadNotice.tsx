import { useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { invoke } from '../bridge.ts';
import type { CommandUiState } from '../../contracts/commands.ts';

export function DownloadNotice({ download, invokeCommand = invoke, useTranslate = useT }: {
  invokeCommand?: typeof invoke; download: NonNullable<CommandUiState['download']>; useTranslate?: typeof useT;
}) {
  const t = useTranslate();
  const [visible, setVisible] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 18000);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return <aside className="difm-download-notice">
    <div role="status">{t('Download saved')}<div className="difm-download-path">{download.path}</div></div>
    <button className="difm-button" type="button" onClick={() => {
      void invokeCommand('files.open_download_folder', { id: download.id }).then(
        () => setVisible(false), (reason: unknown) => setError(reason instanceof Error ? reason.message : t('The download folder is unavailable.')));
    }}>{t('Open folder')}</button>
    {error && <p role="alert">{error}</p>}
  </aside>;
}
