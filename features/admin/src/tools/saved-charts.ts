import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { chartChanges, chartSpec } from '@difm/contracts';
import type { createSavedCharts } from '../adapters/saved-charts.ts';
import { emptyInput } from './input.ts';

export function registerSavedChartCommands<C extends Caller>(registry: Pick<CommandRegistry<C>, 'register'>, charts: ReturnType<typeof createSavedCharts>) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput,
    id: 'visualization.save', description: 'Save a chart to Playground.', input: chartSpec, risk: 'local-reversible', apply: charts.save,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.list', description: 'List saved Playground visualizations.', input: emptyInput, risk: 'read', background: true, apply: charts.list,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.change', description: 'Rename, duplicate, pin, trash or restore a Playground chart.',
    input: chartChanges, risk: 'local-reversible', background: true,
    riskFor: ({ action }, { actor }) => actor === 'agent' && action === 'trash' ? 'destructive' : 'local-reversible',
    revision: charts.revision, apply: charts.change,
  }));
}
