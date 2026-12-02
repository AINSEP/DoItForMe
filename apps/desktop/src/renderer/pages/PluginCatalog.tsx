import { usePluginText } from '../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { CatalogPlugin, PluginBridge } from '../../contracts/plugins.ts';

const statusLabels = { available: 'Available', installed: 'Installed', enabled: 'Enabled' } as const;

function CatalogRow({ row, busy, preview }: { row: CatalogPlugin; busy: boolean; preview: (id: string) => void }) {
  const t = useT();
  const pluginText = usePluginText(row.i18n);
  const { id, name, description, version, status } = row;
  return <li className="jini-install-tab-review difm-package-review">
    <div><strong>{pluginText(name)}</strong><p>{pluginText(description)}</p><small>{t(version)} · {t(statusLabels[status])}</small></div>
    {status === 'available' && <button type="button" className="difm-button" disabled={busy} onClick={() => preview(id)}>{t('Review plugin')}</button>}
  </li>;
}

export function PluginCatalog({ bridge, busy, preview }: { bridge: PluginBridge; busy: boolean; preview: (id: string) => void }) {
  const t = useT();
  const { searchCatalog, onChanged } = bridge;
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<CatalogPlugin[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => void searchCatalog?.({ query, limit: 30 }).then((result) => {
      if (active) { setRows(result); setError(false); }
    }).catch(() => { if (active) setError(true); });
    const timer = window.setTimeout(refresh, 180);
    const unsubscribe = onChanged?.({ listener: refresh });
    return () => { active = false; window.clearTimeout(timer); unsubscribe?.(); };
  }, [query, searchCatalog, onChanged]);
  if (!searchCatalog) return null;
  return <section aria-label={t('Agent plugin catalog')}>
    <label>{t('Search agent plugins')}{' '}<input type="search" maxLength={240} value={query} onChange={({ currentTarget }) => setQuery(currentTarget.value)} /></label>
    {error && <p role="alert">{t('Could not load the plugin catalog.')}</p>}
    <ul className="difm-package-list">
      {rows.filter(({ family }) => family === 'agent').map((row) => <CatalogRow key={row.id} {...{ row, busy, preview }} />)}
    </ul>
  </section>;
}
