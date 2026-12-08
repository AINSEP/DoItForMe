import { useState } from 'react';
import type { ChartSpec } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { chartHash } from './routes.ts';

export function OpenChartButton({ spec, t, save, navigate, reportFailure }: { spec: ChartSpec; t: Translate; save?: (spec: ChartSpec) => Promise<{ id: string }>; navigate(hash: string): void; reportFailure(error: unknown): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!save) return null;
  const open = () => {
    setBusy(true);
    setError(false);
    void save(spec).then(({ id }) => { navigate(chartHash(id)); })
      .catch((problem: unknown) => { reportFailure(problem); setError(true); }).finally(() => setBusy(false));
  };
  return <div className="difm-chat-chart-action">
    <button className="difm-button" type="button" disabled={busy} onClick={open}>{t('Open in Playground')}</button>
    {error && <p role="alert">{t('Could not save this chart.')}</p>}
  </div>;
}
