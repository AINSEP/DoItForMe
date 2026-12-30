import { operationError } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { useState } from 'react';
import type { PluginPageEntry } from '@difm/contracts';
type Access = (input: { contribution: string; digest: string; grant: boolean }) => Promise<unknown>;
import type { PageDialog as Dialog } from '../types.ts';

export function PluginPageAccess({ t, PageDialog, changeAccess, page }: { t: Translate; PageDialog: Dialog; changeAccess: Access; page: PluginPageEntry }) {
  const [review, setReview] = useState(false);
  if (page.trust !== 'reviewed-sandbox' || !page.digest) return <span>{t('Host review required')}</span>;
  const route = `#/plugin/${page.pluginId}/${page.routeKey}`;
  return <div className="difm-view-controls">
    {page.enabled && page.granted && <a className="difm-button" href={route}>{t('Open plugin page')}</a>}
    <button type="button" className="difm-button" onClick={() => setReview(true)}>{t('Review access')}</button>
    {review && <AccessReview t={t} PageDialog={PageDialog} page={page} changeAccess={changeAccess} close={() => setReview(false)} />}
  </div>;
}

function AccessReview({ t, PageDialog, page, changeAccess, close }: { t: Translate; PageDialog: Dialog; page: PluginPageEntry; changeAccess: Access; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const decide = async (grant: boolean) => {
    if (!page.digest) return;
    setBusy(true);
    report('');
    try {
      await changeAccess({ contribution: page.qualifiedId, digest: page.digest, grant });
      close();
    } catch (problem) { report(operationError({ error: problem, fallback: 'Could not change page access.' })); }
    finally { setBusy(false); }
  };
  return <PageDialog title={t('{title} access', { title: page.title })} close={() => { if (!busy) close(); }}>
    <p>{page.publisher} {t('· Version')} {page.version} {t('· Reviewed sandbox')}</p>
    {page.requiresPermissions.length > 0 && <p>{t('Requested access ·')} {page.requiresPermissions.join(', ')}</p>}
    <ul>{page.commands.map(({ id, scope, version }) => <li key={id}>{id} · {scope} · {version}</li>)}</ul>
    {!page.enabled && <p><a href="#/agent-plugins" onClick={close}>{t('Enable the plugin in Add-ons')}</a></p>}
    {error && <p role="alert">{error}</p>}
    <div className="difm-view-controls">
      {page.granted ? <button className="difm-button" type="button" disabled={busy} onClick={() => void decide(false)}>{t('Revoke page access')}</button>
        : <button className="difm-button" type="button" disabled={busy || !page.enabled} onClick={() => void decide(true)}>{t('Grant page access')}</button>}
      <button className="difm-button" type="button" disabled={busy} onClick={close}>{t('Cancel')}</button>
    </div>
  </PageDialog>;
}
