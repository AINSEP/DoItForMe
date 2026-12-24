import { operationError } from '@difm/contracts';
import { useEffect, useState } from 'react';
import type { PluginPageEntry, ViewSummary, ViewsBridge } from '@difm/contracts';


export function useSavedViews(bridge?: ViewsBridge) {
  const [views, setViews] = useState<ViewSummary[]>([]);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!bridge) return;
    let sequence = 0;
    let active = true;
    const read = () => {
      const request = ++sequence;
      void bridge.request({ type: 'list' }).then((items) => {
        if (active && request === sequence) { setViews(items); setError(''); }
      }).catch((problem: unknown) => {
        if (active && request === sequence) setError(operationError({ error: problem, fallback: 'Could not load saved views.' }));
      });
    };
    const off = bridge.onChanged({ listener: read });
    const reconnected = () => { if (!document.hidden) read(); };
    document.addEventListener('visibilitychange', reconnected);
    read();
    return () => { active = false; off(); document.removeEventListener('visibilitychange', reconnected); };
  }, [bridge, attempt]);
  // The list already shown stays while it is read again.
  const retry = () => { setError(''); setAttempt((count) => count + 1); };
  return { views, error, retry };
}

export function usePluginPages(bridge: ViewsBridge | undefined, report: (error: unknown) => void) {
  const [pages, setPages] = useState<PluginPageEntry[]>([]);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    let sequence = 0;
    const read = () => {
      const request = ++sequence;
      void bridge.request({ type: 'pluginPages' }).then((entries) => {
        if (active && request === sequence) setPages(entries);
      }).catch((error: unknown) => { if (active && request === sequence) { setPages([]); report(error); } });
    };
    const off = bridge.onChanged({ listener: read });
    read();
    return () => { active = false; off(); };
  }, [bridge, report]);
  return pages;
}
