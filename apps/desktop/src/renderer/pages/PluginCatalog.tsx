import { useEffect, useState } from 'react';
import type { CatalogPlugin, PluginBridge } from '../../contracts/plugins.ts';

export function PluginCatalog({ bridge, busy, preview }: { bridge: PluginBridge; busy: boolean; preview: (id: string) => void }) {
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
  return <section aria-label="Agent plugin catalog">
    <label>Search agent plugins <input type="search" maxLength={240} value={query} onChange={({ currentTarget }) => setQuery(currentTarget.value)} /></label>
    {error && <p role="alert">Could not load the plugin catalog.</p>}
    <ul className="difm-package-list">
      {rows.filter(({ family }) => family === 'agent').map(({ id, name, description, version, status }) => (
        <li key={id} className="jini-install-tab-review difm-package-review">
          <div><strong>{name}</strong><p>{description}</p><small>{version} · {status}</small></div>
          {status === 'available' && <button type="button" className="difm-button" disabled={busy} onClick={() => preview(id)}>Review plugin</button>}
        </li>
      ))}
    </ul>
  </section>;
}
