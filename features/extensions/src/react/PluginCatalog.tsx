import { actionableFailure } from './failures.ts';
import type { PackageActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { useEffect, useState, type ReactNode } from 'react';
import type { CatalogPlugin, PluginFamily } from '@difm/contracts';
import { InstallOutcome, usePackageInstall } from './PackageInstall.tsx';
import { packageIcon } from './package-icon.ts';

const catalogLimit = 30;

/** Catalog rows read through the same search command the assistant uses (plugin.search). */
export function useCatalog({ bridge, query }: { bridge: PackageActions; query: string }) {
  const { searchCatalog, onChanged } = bridge;
  const [rows, setRows] = useState<CatalogPlugin[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => void searchCatalog?.({ query, limit: catalogLimit }).then((result) => {
      if (active) { setRows(result); setError(false); }
    }).catch((error: unknown) => { if (active && actionableFailure(error)) setError(true); });
    const timer = window.setTimeout(refresh, query ? 180 : 0);
    const unsubscribe = onChanged?.({ listener: refresh });
    return () => { active = false; window.clearTimeout(timer); unsubscribe?.(); };
  }, [query, searchCatalog, onChanged]);
  return { rows, error };
}

function DownloadedRow({ ui, row, busy, review }: { row: CatalogPlugin; busy: boolean; review: (id: string) => void } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const pluginText = usePluginText(row.i18n);
  const name = pluginText(row.name);
  return <li className="jini-plugin-row difm-installed-package difm-downloaded-package">
    <div className="jini-plugin-row-main">
      <div className="jini-plugin-row-summary">
        <span className="jini-plugin-row-glyph"><ui.Glyph name={packageIcon({ id: row.id })} /></span>
        <div className="jini-plugin-row-text">
          <div className="jini-plugin-row-heading"><strong className="jini-plugin-row-name">{name}</strong>
            <span className="jini-plugin-row-version">{row.version}</span></div>
          <span className="jini-plugin-row-subline">{row.description ? pluginText(row.description) : row.id}</span>
        </div>
      </div>
      <div className="jini-plugin-row-actions">
        <span className="difm-status-pill">{t('Not installed')}</span>
        <button type="button" className="jini-plugin-icon-btn" aria-label={t('Review {v1}', { v1: name })} title={t('Review plugin')}
          disabled={busy} onClick={() => review(row.id)}><ui.Glyph name="eye-line" /></button>
      </div>
    </div>
  </li>;
}

function CatalogEmpty({ ui, searching }: { ui: ExtensionUi; searching: boolean }) {
  const t = ui.useT();
  return <div className="difm-card"><ui.EmptyState title={searching ? t('No matching plugins.') : t('Every downloaded plugin is installed')}
    hint={t('Find them on the Installed tab.')} /></div>;
}

function CatalogNotes({ ui, rows, available, error, query, busy, outcome }: {
  ui: ExtensionUi; rows?: CatalogPlugin[]; available?: CatalogPlugin[]; error: boolean; query: string; busy: boolean; outcome: ReactNode;
}) {
  const t = ui.useT();
  const full = rows?.length === catalogLimit && rows.every(({ status }) => status === 'available');
  return <>
    {error && <p role="alert">{t('Could not load the plugin catalog.')}</p>}
    {!rows && !error && <p role="status">{t('Loading packages…')}</p>}
    {busy && <p role="status">{t('Reading package…')}</p>}
    {outcome}
    {available?.length === 0 && <CatalogEmpty ui={ui} searching={Boolean(query.trim())} />}
    {full && <p className="difm-package-note">{t('Showing the first {v1}. Search to find a specific plugin.', { v1: catalogLimit })}</p>}
  </>;
}

/**
 * Downloaded: plugins that ship with Do It For Me or Jini but are not installed yet. Each eye opens the same
 * review modal as Add a plugin (files, then Install or Cancel); installed copies live on the Installed tab.
 */
export function PluginCatalog({ ui, bridge, family, useCatalogHook = useCatalog, usePackageInstallHook = usePackageInstall }: {
  bridge: PackageActions; family: PluginFamily; ui: ExtensionUi; useCatalogHook?: typeof useCatalog; usePackageInstallHook?: typeof usePackageInstall;
}) {
  const { useT } = ui;
  const t = useT();
  const [query, setQuery] = useState('');
  const { rows, error } = useCatalogHook({ bridge, query });
  const install = usePackageInstallHook({ bridge, family });
  if (!bridge.searchCatalog) return null;
  const available = rows?.filter((row) => row.family === family && row.status === 'available');
  const reviewing = install.busy || install.state.phase === 'review';
  return <section className="difm-package-panel" aria-label={t('Downloaded plugins')} aria-busy={install.busy}>
    <div className="difm-package-toolbar">
      <label className="difm-search">
        <ui.Glyph name="search-line" />
        <input type="search" maxLength={240} aria-label={t('Search downloaded plugins')} placeholder={t('Search downloaded plugins')} value={query}
          onChange={({ currentTarget }) => setQuery(currentTarget.value)} />
      </label>
    </div>
    <p className="difm-package-note">{t('These plugins come with Do It For Me. Review one to read its files, then install it. New plugins start enabled.')}</p>
    <CatalogNotes ui={ui} rows={rows} available={available} error={error} query={query} busy={install.busy}
      outcome={<InstallOutcome ui={ui} install={install} />} />
    {!!available?.length && <ul className="difm-package-list">
      {available.map((row) => <DownloadedRow ui={ui} key={row.id} row={row} busy={reviewing} review={install.previewBundled} />)}
    </ul>}
  </section>;
}
