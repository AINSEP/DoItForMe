import { useT } from '@jini-ai/ui';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { LoginSummary, LoginsBridge } from '../../../contracts/logins.ts';
import { IconButton } from '../../components/IconButton.tsx';
import { Glyph } from '../../components/ShellChrome.tsx';

export const loginVersion = ({ id, revision }: LoginSummary) => ({ id, expectedRevision: revision });
type RowAction = 'edit' | 'delete';
type RowProps = { row: LoginSummary; bridge: LoginsBridge; choose: (action: RowAction, row: LoginSummary) => void; status: (text: string) => void };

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
  const secret = async () => (await bridge.request({ action: 'reveal', version: loginVersion(row) })).password;
  const perform = (work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    void work().catch(() => status('Could not access the password or clipboard.')).finally(() => { pending.current = false; });
  };
  const copy = (get: () => string | Promise<string>, message: string) => perform(async () => {
    await navigator.clipboard.writeText(await get());
    status(message);
  });
  return { value, toggle: () => value === undefined ? perform(async () => setValue(await secret())) : setValue(undefined),
    copyPassword: () => copy(secret, 'Password copied.'), copyUser: () => copy(() => row.username, 'Username copied.') };
}

function LoginRow(props: RowProps) {
  const t = useT();
  const { row, choose } = props;
  const { value, toggle, copyPassword, copyUser } = usePassword(props);
  return <li className="difm-password-row">
    <div className="difm-password-identity"><strong>{row.username || t('No username')}</strong>
      {row.name && <span>{row.name}</span>}
      <code aria-label={value === undefined ? t('Masked password') : t('Password')}>{value ?? '••••••••'}</code>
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

export function LoginRows({ rows, ...props }: Omit<RowProps, 'row'> & { rows: LoginSummary[] }) {
  const t = useT();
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
