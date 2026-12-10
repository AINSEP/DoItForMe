import { describeFailure } from '../failure.ts';
import type { LoginViewActions, VaultDialogUi } from '../ports.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { LoginRedactState, LoginSummary } from '@difm/contracts';
import { RedactToggle } from '../RedactToggle.tsx';
import { RemixIcon as Glyph } from '@jini-ai/ui';

export const loginVersion = ({ id, revision }: LoginSummary) => ({ id, expectedRevision: revision });
type RowAction = 'edit' | 'delete';
type RowProps = { ui: VaultDialogUi; row: LoginSummary; bridge: LoginViewActions; choose: (action: RowAction, row: LoginSummary) => void; status: (text: string) => void };

function usePassword({ row, bridge, status }: RowProps) {
  const pending = useRef(false);
  const [value, setValue] = useState<string>();
  const hide = useEffectEvent(() => setValue(undefined));
  useEffect(() => {
    if (value === undefined) return;
    const timeout = window.setTimeout(hide, 20_000);
    const hidden = () => { if (document.hidden) hide(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('blur', hide);
    };
  }, [value]);
  const secret = async () => (await bridge.run({ action: 'reveal', version: loginVersion(row) })).password;
  const perform = (work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    void work().catch((error: unknown) => status(describeFailure(error, 'Could not access the password or clipboard.'))).finally(() => { pending.current = false; });
  };
  const copy = (get: () => string | Promise<string>, message: string) => perform(async () => {
    await bridge.copyText(await get());
    status(message);
  });
  return { value, toggle: () => value === undefined ? perform(async () => setValue(await secret())) : setValue(undefined),
    copyPassword: () => copy(secret, 'Password copied.'), copyUser: () => copy(() => row.username, 'Username copied.') };
}

function LoginRow({ useTranslate = useT, usePasswordHook = usePassword, ...props }: RowProps & { useTranslate?: typeof useT; usePasswordHook?: typeof usePassword }) {
  const t = useTranslate();
  const { IconButton } = props.ui;
  const { row, choose } = props;
  const { value, toggle, copyPassword, copyUser } = usePasswordHook(props);
  const [redactBusy, setRedactBusy] = useState(false);
  const { redactInChat, redactable } = row as LoginSummary & LoginRedactState;
  const setRedact = (on: boolean) => {
    if (!props.bridge.runSetRedact || redactBusy) return;
    setRedactBusy(true);
    void props.bridge.runSetRedact({ id: row.id, on })
      .catch((error: unknown) => props.status(describeFailure(error, 'Could not change Redact in chat for this password.')))
      .finally(() => setRedactBusy(false));
  };
  return <li className="difm-password-row">
    <div className="difm-password-identity"><strong>{row.username || t('No username')}</strong>
      {row.name && <span>{row.name}</span>}
      <code aria-label={value === undefined ? t('Masked password') : t('Password')}>{value ?? '••••••••'}</code>
      {props.bridge.runSetRedact && <RedactToggle on={redactInChat === true} allowed={redactable !== false} busy={redactBusy} change={setRedact} t={t} />}
    </div>
    <div className="difm-mcp-actions">
      <IconButton label={t('Copy username')} icon="file-copy-line" onClick={copyUser} disabled={!row.username} />
      <IconButton label={t(value === undefined ? 'Show password' : 'Hide password')} icon={value === undefined ? 'eye-line' : 'eye-off-line'} onClick={toggle} />
      <IconButton label={t('Copy password')} icon="clipboard-line" onClick={copyPassword} />
      <IconButton label={t('Edit website login')} icon="edit-line" onClick={() => choose('edit', row)} />
      <IconButton label={t('Move to Trash')} icon="delete-bin-line" onClick={() => choose('delete', row)} />
    </div>
  </li>;
}

function SiteIcon({ site }: { site: string }) {
  const [failed, setFailed] = useState(false);
  return <span className="difm-password-favicon" aria-hidden="true">
    {failed ? <Glyph name="global-line" /> : <img alt="" src={site + '/favicon.ico'} referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
  </span>;
}

export function LoginRows({ rows, useTranslate = useT, ...props }: Omit<RowProps, 'row'> & { rows: LoginSummary[]; useTranslate?: typeof useT }) {
  const t = useTranslate();
  const groups = new Map<string, LoginSummary[]>();
  for (const row of rows) {
    const site = new URL(row.url).origin;
    const group = groups.get(site);
    if (group) group.push(row);
    else groups.set(site, [row]);
  }
  if (!groups.size) return <p role="status">{t('No matching website logins.')}</p>;
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([site, logins]) =>
    <article className="difm-card difm-password-group" key={site}>
      <h3><SiteIcon site={site} />{new URL(site).host}</h3>
      <ul>{logins.map((row) => <LoginRow key={row.id + '-' + row.revision} row={row} {...props} />)}</ul>
    </article>);
}
