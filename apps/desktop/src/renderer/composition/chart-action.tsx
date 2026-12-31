import { openRoute } from '@difm/contracts/route-location';
import { useT } from '@jini-ai/ui';
import type { ChartSpec } from '@difm/contracts';
import { OpenChartButton as Action } from '@difm/views-design/react';
import { invoke, readBridge } from '../bridge.ts';

function reportChartSave(error: unknown) {
  console.warn('Could not add this chart to the canvas.', error instanceof Error ? error.name : typeof error);
}

export function OpenChartButton({ spec }: { spec: ChartSpec }) {
  const commands = readBridge({ win: window })?.commands;
  return <Action spec={spec} t={useT()} add={commands ? (input) => invoke('playground.canvas.add', { spec: input }) : undefined}
    reportFailure={reportChartSave} navigate={(hash) => { openRoute(hash); }} />;
}
