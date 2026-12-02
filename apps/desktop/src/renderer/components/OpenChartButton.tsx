import { useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { ChartSpec } from '../../contracts/app-data.ts';
import { readBridge } from '../bridge.ts';
import { chartHash } from '../pages/playground/routes.ts';

export function OpenChartButton({ spec }: { spec: ChartSpec }) {
  const t = useT();
  const bridge = readBridge({ win: window })?.appData;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!bridge) return null;
  const open = () => {
    setBusy(true);
    setError(false);
    void bridge.saveChart(spec).then(({ id }) => { location.hash = chartHash(id); })
      .catch(() => setError(true)).finally(() => setBusy(false));
  };
  return <div className="difm-chat-chart-action">
    <button className="difm-button" type="button" disabled={busy} onClick={open}>{t('Open in Playground')}</button>
    {error && <p role="alert">{t('Could not save this chart.')}</p>}
  </div>;
}
