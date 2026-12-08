import { useT } from '@jini-ai/ui';
import type { ChartSpec } from '@difm/contracts';
import { OpenChartButton as Action } from '@difm/views-design/react';
import { readBridge } from '../bridge.ts';
import { saveWorkspaceChart } from './command-effects.ts';

function reportChartSave(error: unknown) {
  console.warn('Could not save this chart.', error instanceof Error ? error.name : typeof error);
}

export function OpenChartButton({ spec }: { spec: ChartSpec }) {
  const appData = readBridge({ win: window })?.appData;
  return <Action spec={spec} t={useT()} save={appData ? (input) => saveWorkspaceChart(appData, input) : undefined}
    reportFailure={reportChartSave} navigate={(hash) => { location.hash = hash; }} />;
}
