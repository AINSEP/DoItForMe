import type { VaultDialogUi } from '../ports.ts';
import type { useT } from '@jini-ai/ui';
import { useId, useState, type FormEvent } from 'react';
import { exactRedactable, loginWrite, type LoginSummary, type LoginWrite } from '@difm/contracts';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function generatePassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return ['A', 'a', '1', '-'].map((character, index) => {
    const group = [alphabet.slice(0, 26), alphabet.slice(26, 52), alphabet.slice(52, 62), '-_'][index]!;
    return group[bytes[index]! % group.length] ?? character;
  }).join('') + Array.from(bytes.slice(4), (byte) => alphabet[byte % alphabet.length]).join('');
}

function readForm(form: HTMLFormElement, row?: LoginSummary) {
  const fields = new FormData(form);
  const field = (name: string) => String(fields.get(name) ?? '');
  return loginWrite.safeParse({
    name: field('name'), url: field('url'), username: field('username'), password: field('password') || undefined,
    extraOrigins: field('origins').split(/[\n,]/u).map((value) => value.trim()).filter(Boolean), note: field('note'),
    version: row && { id: row.id, expectedRevision: row.revision },
  });
}

function PasswordField({ row, password, setPassword, t, VaultSecretInput }: Pick<VaultDialogUi, 'VaultSecretInput'> & {
  row?: LoginSummary; password: string; setPassword: (value: string) => void; t: ReturnType<typeof useT>;
}) {
  const passwordId = useId();
  return <div className="difm-secret-field">
    <label htmlFor={passwordId}>{t('Password')}</label>
    <VaultSecretInput id={passwordId} name="password" label={t('Password')} autoComplete="new-password" required={!row}
      toggleLabels={{ show: t('Show password'), hide: t('Hide password') }} value={password}
      onChange={(event) => setPassword(event.currentTarget.value)} maxLength={8192} />
    {row && <small>{t('Leave the password blank to keep it.')}</small>}
    {password && !exactRedactable(password) && <small className="difm-secret-warning" role="status">{t('Too short to hide in chat')}</small>}
    <button type="button" className="difm-button" onClick={() => setPassword(generatePassword())}>{t('Generate password')}</button>
  </div>;
}

export function LoginForm({ row, busy, error, save, close, ui: { WorkspaceDialog, DialogForm, VaultSecretInput }, useTranslate }: {
  ui: VaultDialogUi; useTranslate: typeof useT;
  row?: LoginSummary; busy: boolean; error: string; save: (input: LoginWrite) => void; close: () => void;
}) {
  const t = useTranslate();
  const [password, setPassword] = useState('');
  const [invalid, setInvalid] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = readForm(event.currentTarget, row);
    setInvalid(!parsed.success);
    if (parsed.success) { setPassword(''); save(parsed.data); }
  };
  return <WorkspaceDialog title={t(row ? 'Edit website login' : 'Add website login')} size="small" pending={busy} onClose={close}>
    <DialogForm onSubmit={submit} actions={<>
      <button type="button" className="difm-button" onClick={close} disabled={busy}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary" disabled={busy}>{t('Save login')}</button>
    </>}>
      <fieldset className="difm-secret-form difm-password-form" disabled={busy}>
        <label>{t('Website')}<input name="url" type="url" maxLength={2048} defaultValue={row?.url} required data-jini-autofocus /></label>
        <label>{t('Additional matching origins')}<textarea name="origins" rows={2} maxLength={40960} defaultValue={row?.extraOrigins.join('\n')} /></label>
        <label>{t('Name (optional)')}<input name="name" maxLength={120} defaultValue={row?.name} /></label>
        <label>{t('Username or email')}<input name="username" autoComplete="off" maxLength={320} defaultValue={row?.username} /></label>
        <PasswordField row={row} password={password} setPassword={setPassword} t={t} VaultSecretInput={VaultSecretInput} />
        <label>{t('Note (optional)')}<textarea name="note" rows={2} maxLength={8192} defaultValue={row?.note} /></label>
        {invalid && <p role="alert">{t('Enter an HTTPS website and valid matching origins.')}</p>}
        {error && <p role="alert">{t(error)}</p>}
      </fieldset>
    </DialogForm>
  </WorkspaceDialog>;
}
