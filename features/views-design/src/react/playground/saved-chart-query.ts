import { useEffect, useState } from 'react';
import type { SavedChart } from '@difm/contracts';

export type SavedChartReads = {
  listCharts(): Promise<SavedChart[]>;
  onChartsChanged(input: { listener(): void }): () => void;
};

export function useSavedCharts(bridge: SavedChartReads | undefined) {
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
        setCharts(rows);
        setNotice(false);
      }).catch((error: unknown) => { if (current && started === sequence && error !== undefined) setNotice(true); });
    };
    load();
    const unsubscribe = bridge.onChartsChanged({ listener: load });
    return () => { current = false; unsubscribe(); };
  }, [bridge, attempt]);
  return { charts, notice, refresh: () => retry((value) => value + 1) };
}
