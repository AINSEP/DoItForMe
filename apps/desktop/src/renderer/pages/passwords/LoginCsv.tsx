import { useT } from '@jini-ai/ui';
import { useState, type FormEvent } from 'react';
import type { LoginPreview, LoginsBridge } from '../../../contracts/logins.ts';
import { DialogForm, WorkspaceConfirmation, WorkspaceDialog } from '../../components/WorkspaceDialog.tsx';

const labels = { new: 'New login', duplicate: 'Duplicate', invalid: 'Invalid row' };

function Preview({ rows }: LoginPreview) {
  const t = useT();
  return <div className="difm-password-preview"><table>
    <thead><tr><th>{t('Row')}</th><th>{t('Website')}</th><th>{t('Username or email')}</th><th>{t('Status')}</th></tr></thead>
    <tbody>{rows.map(({ line, site, username, status }) => <tr key={line}>
      <td>{line}</td><td>{site}</td><td>{username}</td><td>{t(labels[status])}</td>
    </tr>)}</tbody>
  </table></div>;
}

export function LoginCsvImport({ bridge, close, imported }: { bridge: LoginsBridge; close: () => void; imported: (count: number, skipped: number) => void }) {
  const t = useT();
  const [selection, setSelection] = useState<{ csv: string; preview: LoginPreview }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const process = (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    void work().catch(() => setError('Could not import the Chrome passwords CSV.')).finally(() => setBusy(false));
  };
  const read = (file?: File) => {
    setSelection(undefined);
    if (!file) return;
    process(async () => {
      if (file.size > 250_000) throw new Error();
      const csv = await file.text();
      setSelection({ csv, preview: await bridge.request({ action: 'preview', csv }) });
    });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selection || busy) return;
    const duplicates = new FormData(event.currentTarget).get('duplicates') === 'replace' ? 'replace' : 'skip';
    process(async () => {
      const result = await bridge.request({ action: 'import', csv: selection.csv, duplicates });
      imported(result.imported, result.skipped);
    });
  };
  return <WorkspaceDialog title={t('Import Chrome passwords')} pending={busy} onClose={close}>
    <DialogForm onSubmit={submit} actions={<>
      <button type="button" className="difm-button" onClick={close} disabled={busy}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary" disabled={!selection?.preview.rows.length || busy}>{t('Import logins')}</button>
    </>}>
      <div className="difm-secret-form">
        <label>{t('Chrome passwords CSV')}<input type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => read(event.currentTarget.files?.[0])} /></label>
        {selection && <><Preview {...selection.preview} />
          <label>{t('Duplicate accounts')}<select name="duplicates" disabled={busy}>
            <option value="skip">{t('Skip duplicates')}</option><option value="replace">{t('Replace matching logins')}</option>
          </select></label>
        </>}
        {error && <p role="alert">{t(error)}</p>}
      </div>
    </DialogForm>
  </WorkspaceDialog>;
}

async function download(bridge: LoginsBridge) {
  const { csv } = await bridge.request({ action: 'export' });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'doitforme-passwords.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function LoginCsvExport({ bridge, close, saved }: { bridge: LoginsBridge; close: () => void; saved: () => void }) {
  const t = useT();
  return <WorkspaceConfirmation title={t('Export website passwords?')} confirmLabel={t('Download CSV')} onCancel={close}
    body={<p>{t('The CSV contains readable passwords. Keep it private and remove it when you are done.')}</p>}
    onConfirm={async () => { await download(bridge); saved(); }} />;
}
