import { useEffect, useState } from 'react';
import { chartData, type AppDataBridge } from '../../../contracts/app-data.ts';
import type { SavedChart } from '@difm/views-design/react';

export function useSavedCharts(bridge: AppDataBridge | undefined) {
  const [charts, setCharts] = useState<SavedChart[]>();
  const [notice, setNotice] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!bridge) return;
    let current = true;
    let sequence = 0;
    const load = () => {
      const started = ++sequence;
      void bridge.listCharts().then((rows) => {
        if (!current || started !== sequence) return;
        setCharts(rows.map(({ spec, ...saved }) => ({ ...saved, chart: chartData(spec) })));
        setNotice(false);
      }).catch((error: unknown) => { if (current && started === sequence && error !== undefined) setNotice(true); });
    };
    load();
    const unsubscribe = bridge.onChartsChanged({ listener: load });
    return () => { current = false; unsubscribe(); };
  }, [bridge, attempt]);
  return { charts, notice, refresh: () => retry((value) => value + 1) };
}
