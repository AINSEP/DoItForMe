import { useState } from 'react';
import type { ChartSpec } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { canvasHash } from './Canvas.tsx';

/** Puts a chat chart on the Playground canvas, then opens the canvas. Naming and saving happen there. */
export function OpenChartButton({ spec, t, add, navigate, reportFailure }: {
  spec: ChartSpec; t: Translate; add?: (spec: ChartSpec) => Promise<unknown>; navigate(hash: string): void; reportFailure(error: unknown): void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!add) return null;
  const open = () => {
    setBusy(true);
    setError(false);
    void add(spec).then(() => { navigate(canvasHash); })
      .catch((problem: unknown) => { reportFailure(problem); setError(true); }).finally(() => setBusy(false));
  };
  return <div className="difm-chat-chart-action">
    <button className="difm-button" type="button" disabled={busy} onClick={open}>{t('Add to canvas')}</button>
    {error && <p role="alert">{t('Could not add this chart to the canvas.')}</p>}
  </div>;
}
