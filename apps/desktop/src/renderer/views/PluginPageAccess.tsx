import { useState } from 'react';
import type { PluginPageEntry } from '../../contracts/plugin-ui.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { describeError } from './live-data.ts';
import { PageDialog } from './PageDialog.tsx';

export function PluginPageAccess({ bridge, page }: { bridge: ViewsBridge; page: PluginPageEntry }) {
  const [review, setReview] = useState(false);
  if (page.trust !== 'reviewed-sandbox' || !page.digest) return <span>Host review required</span>;
  const route = `#/plugin/${page.pluginId}/${page.routeKey}`;
  return <div className="difm-view-controls">
    {page.enabled && page.granted && <a className="difm-button" href={route}>Open plugin page</a>}
    <button type="button" className="difm-button" onClick={() => setReview(true)}>Review access</button>
    {review && <AccessReview page={page} bridge={bridge} close={() => setReview(false)} />}
  </div>;
}

function AccessReview({ page, bridge, close }: { page: PluginPageEntry; bridge: ViewsBridge; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const decide = async (grant: boolean) => {
    if (!page.digest) return;
    setBusy(true);
    report('');
    try {
      await bridge.request({ type: 'pluginPageAccess', contribution: page.qualifiedId, digest: page.digest, grant });
      close();
    } catch (problem) { report(describeError(problem, 'Could not change page access.')); }
    finally { setBusy(false); }
  };
  return <PageDialog title={`${page.title} access`} close={() => { if (!busy) close(); }}>
    <p>{page.publisher} · Version {page.version} · Reviewed sandbox</p>
    {page.requiresPermissions.length > 0 && <p>Requested access · {page.requiresPermissions.join(', ')}</p>}
    <ul>{page.commands.map(({ id, scope, version }) => <li key={id}>{id} · {scope} · {version}</li>)}</ul>
    {!page.enabled && <p><a href="#/agent-plugins" onClick={close}>Enable the plugin in Add-ons</a></p>}
    {error && <p role="alert">{error}</p>}
    <div className="difm-view-controls">
      {page.granted ? <button className="difm-button" type="button" disabled={busy} onClick={() => void decide(false)}>Revoke page access</button>
        : <button className="difm-button" type="button" disabled={busy || !page.enabled} onClick={() => void decide(true)}>Grant page access</button>}
      <button className="difm-button" type="button" disabled={busy} onClick={close}>Cancel</button>
    </div>
  </PageDialog>;
}
