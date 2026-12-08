import { chartChanges, chartSpec } from '@difm/contracts';

export function savedChartActions(invoke: (id: string, input: unknown) => Promise<unknown>) {
  return {
    save: (input: unknown) => invoke('visualization.save', chartSpec.parse(input)),
    list: () => invoke('visualization.list', {}),
    change: (input: unknown) => invoke('visualization.change', chartChanges.parse(input)),
  };
}
