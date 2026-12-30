import { useEffect, useState, type FormEvent } from 'react';
import type { ActionMode, InstalledPackage, McpSourceView, PluginCatalogs } from '@difm/contracts';
import { useInstalledPackages } from '../PackageList.tsx';
import { reportSettingsFailure } from '../failures.ts';
import type { IntegrationActions } from '../ui-actions.ts';
import type { ExtensionUi } from '../ui.ts';

/** A plugin or owner-added integration, keyed by the ID that a saved permission stores for it. */
type AllowableApp = { id: string; name: string; catalogs?: PluginCatalogs; pickable: boolean };
type Change = (target: string, allowed: boolean) => void;

// Plugin IDs and integration IDs only use these characters, so nothing else can ever match a request.
const appId = /^[A-Za-z0-9_-]{1,80}$/u;
const other = 'not-in-the-list:';

function hasTools({ contributions, mcpServers }: InstalledPackage) {
  return Object.keys({ ...contributions?.chatTools, ...contributions?.actions }).length > 0 || mcpServers.length > 0;
}

function pluginApp(plugin: InstalledPackage): AllowableApp {
  return { id: plugin.id, name: plugin.contributions?.displayName ?? plugin.name, catalogs: plugin.i18n, pickable: hasTools(plugin) };
}

// A plugin's own connection is allowed under the plugin's ID, so only owner-added connections are offered.
const connectionApp = ({ id, label, pluginManaged }: McpSourceView): AllowableApp => ({ id, name: label, pickable: !pluginManaged });

export function useConnections({ bridge }: { bridge: IntegrationActions | undefined }) {
  const [sources, setSources] = useState<readonly McpSourceView[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!bridge) return;
    let current = true;
    void bridge.list().then((rows) => { if (current) setSources(rows); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [bridge, attempt]);
  const retry = () => { setFailed(false); setAttempt((value) => value + 1); };
  return { sources, failed: failed || !bridge, retry };
}

const isLoading = (list: unknown, failed: boolean) => !list && !failed;

/** Reads the two saved lists. Neither read connects to anything, asks the system for access, or grants anything. */
export function useAllowableApps({ ui, useInstalledPackagesHook = useInstalledPackages, useConnectionsHook = useConnections }: {
  ui: ExtensionUi; useInstalledPackagesHook?: typeof useInstalledPackages; useConnectionsHook?: typeof useConnections;
}) {
  const bridge = ui.readBridge();
  const plugins = bridge?.plugins;
  const { packages, error, retry: retryPlugins } = useInstalledPackagesHook({ bridge: plugins });
  const { sources, failed, retry: retryConnections } = useConnectionsHook({ bridge: bridge?.mcp });
  const pluginsFailed = Boolean(error) || !plugins;
  return {
    apps: [...(packages ?? []).map(pluginApp), ...(sources ?? []).map(connectionApp)],
    loading: isLoading(packages, pluginsFailed) || isLoading(sources, failed),
    failed: pluginsFailed || failed,
    retry: () => { retryPlugins(); retryConnections(); },
  };
}

function useAppName({ ui, app, fallback }: { ui: ExtensionUi; app: AllowableApp | undefined; fallback: string }) {
  const { usePluginText } = ui;
  const pluginText = usePluginText(app?.catalogs);
  if (!app) return fallback;
  return app.catalogs ? pluginText(app.name) : app.name;
}

function useCatalogApp(ui: ExtensionUi, target?: string) {
  const search = ui.readBridge()?.plugins?.searchCatalog;
  const [match, setMatch] = useState<AllowableApp>();
  useEffect(() => {
    if (!search || !target) return;
    let current = true;
    void search({ query: target, limit: 30 }).then((rows) => {
      const row = rows.find(({ id }) => id === target);
      if (current) setMatch(row && { id: row.id, name: row.name, catalogs: row.i18n, pickable: false });
    }).catch((error: unknown) => reportSettingsFailure(error, 'plugin.search'));
    return () => { current = false; };
  }, [search, target]);
  return match?.id === target ? match : undefined;
}

function PermissionRow({ ui, target, app, missing, change, useAppNameHook = useAppName, useCatalogAppHook = useCatalogApp }: {
  target: string; app?: AllowableApp; missing: boolean; change: Change; useAppNameHook?: typeof useAppName; useCatalogAppHook?: typeof useCatalogApp;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const catalog = useCatalogAppHook(ui, missing ? target : undefined);
  const label = useAppNameHook({ ui, app: app ?? catalog, fallback: target });
  const name = missing ? t('{name} (Not installed)', { name: label }) : label;
  return <li>
    <span>{name}</span><button className="difm-button" type="button" aria-label={t('Revoke access to {target}', { target: name })} onClick={() => change(target, false)}>{t('Revoke')}</button>
  </li>;
}

export function Permissions({ ui, mode, values, change, apps = [], loaded = true }: {
  mode: ActionMode; values: string[]; change: Change; apps?: readonly AllowableApp[]; loaded?: boolean;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <h4>{t(mode === 'browser-tab' ? 'Allowed sites' : 'Allowed apps')}</h4>
    {values.length ? <ul className="difm-action-permissions">{values.map((target) => {
      const app = apps.find(({ id }) => id === target);
      return <PermissionRow ui={ui} key={target} target={target} app={app} missing={mode === 'plugin' && loaded && !app} change={change} />;
    })}
    </ul> : <p>{t('No permissions saved.')}</p>}
  </>;
}

function AppOption({ ui, app, useAppNameHook = useAppName }: { app: AllowableApp; useAppNameHook?: typeof useAppName } & { ui: ExtensionUi }) {
  const name = useAppNameHook({ ui, app, fallback: app.id });
  return <option value={app.id}>{name}</option>;
}

function AllowAppForm({ ui, apps, change }: { apps: readonly AllowableApp[]; change: Change } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [choice, setChoice] = useState('');
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(false);
  const manual = choice === other;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const target = manual ? typed.trim() : choice;
    if (!target) return;
    if (!appId.test(target)) { setInvalid(true); return; }
    change(target, true);
    setChoice('');
    setTyped('');
    setInvalid(false);
  };
  return <>
    <form className="difm-action-fields" onSubmit={submit}>
      <label>{t('Plugin or integration')}<select name="choice" required value={choice} onChange={(event) => { setChoice(event.target.value); setInvalid(false); }}>
        <option value="">{t('Choose one')}</option>
        {apps.map((app) => <AppOption ui={ui} key={app.id} app={app} />)}
        <option value={other}>{t('Not in the list')}</option>
      </select></label>
      {manual && <label>{t('Plugin or integration ID')}
        <input name="target" type="text" maxLength={80} required value={typed} onChange={(event) => setTyped(event.target.value)} />
      </label>}
      <button className="difm-button" type="submit">{t('Allow app')}</button>
    </form>
    {manual && <p>{t('Type its ID, for example google-calendar.')}</p>}
    {invalid && <p role="alert">{t('That is not a valid ID. Use letters, numbers, hyphens or underscores, with no spaces.')}</p>}
  </>;
}

export function PluginPermissions({ ui, values, change, useAllowableAppsHook = useAllowableApps }: {
  values: string[]; change: Change; useAllowableAppsHook?: typeof useAllowableApps;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const { apps, loading, failed, retry } = useAllowableAppsHook({ ui });
  const choices = apps.filter(({ id, pickable }) => pickable && !values.includes(id));
  return <div>
    <Permissions ui={ui} mode="plugin" values={values} change={change} apps={apps} loaded={!loading && !failed} />
    {loading && <p role="status">{t('Loading plugins and integrations…')}</p>}
    {failed && <>
      <p role="alert">{t('Could not load the list of plugins and integrations.')}</p>
      <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>
    </>}
    {!loading && !failed && !choices.length && <p>{t('Nothing else to choose from the list.')}</p>}
    <AllowAppForm ui={ui} apps={choices} change={change} />
  </div>;
}
