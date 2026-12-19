import { revisionBinding, defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { canvasAdd, canvasCardId, canvasMove, chartChanges, chartOpenInput, chartSaveInput, chartSearchInput, chartSpec } from '@difm/contracts';
import type { createPlaygroundCanvas } from '../adapters/playground-canvas.ts';
import type { createSavedCharts } from '../adapters/saved-charts.ts';
import { emptyInput } from './input.ts';

type Registry<C extends Caller> = Pick<CommandRegistry<C>, 'register'>;
const exampleId = '00000000-0000-4000-8000-000000000001';
const exampleChart = { chart: { style: 'bar' as const, title: 'Sales by month', rows: [{ name: 'Jan', value: 12 }, { name: 'Feb', value: 18 }] } };

export function registerSavedChartCommands<C extends Caller>(registry: Registry<C>, charts: ReturnType<typeof createSavedCharts>) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput,
    id: 'visualization.save', description: 'Save a chart to Playground.', input: chartSpec, risk: 'local-reversible', apply: charts.save,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.list', description: 'List saved Playground visualizations.', input: emptyInput, risk: 'read', background: true, apply: charts.list,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.search', description: 'Search saved Playground charts by name, description, notes or chart title. Returns IDs, specs and notes.',
    input: chartSearchInput, risk: 'read', background: true, example: { query: 'sales', limit: 10 }, apply: charts.search,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.change', description: 'Rename, duplicate, pin, trash or restore a saved Playground chart, or edit its name, description and notes.',
    input: chartChanges, risk: 'local-reversible', background: true,
    riskFor: ({ action }, { actor }) => actor === 'agent' && action === 'trash' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'visualization.change', chartChanges, charts.revision), apply: charts.change,
  }));
}

/** The Playground canvas: a 24-column grid where each chart card has a cell position (x, y) and size (w, h). */
export function registerCanvasCommands<C extends Caller>(registry: Registry<C>, canvas: ReturnType<typeof createPlaygroundCanvas>) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput,
    id: 'playground.canvas.list', description: 'List the chart cards on the Playground canvas with their IDs, grid positions, sizes, specs and saved chart IDs.',
    input: emptyInput, risk: 'read', background: true, apply: canvas.list,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'playground.canvas.add', description: 'Add a chart card to the Playground canvas. Leave x and y out to place it in the next free slot.',
    input: canvasAdd, risk: 'local-reversible', background: true, example: { spec: exampleChart }, apply: canvas.add,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'playground.canvas.move', description: 'Move or resize a chart card on the Playground canvas. Positions are grid cells: x 0-23 columns, y rows.',
    input: canvasMove, risk: 'local-reversible', background: true, example: { id: exampleId, x: 12, y: 0, w: 12, h: 8 }, apply: canvas.move,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'playground.canvas.remove', description: 'Remove a chart card from the Playground canvas. Saved charts stay in Saved.',
    input: canvasCardId, risk: 'local-reversible', background: true, example: { id: exampleId }, apply: canvas.remove,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'playground.canvas.restore', description: 'Put a removed chart card back on the Playground canvas (undo remove).',
    input: canvasCardId, risk: 'local-reversible', background: true, example: { id: exampleId }, apply: canvas.restore,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.saveCard', description: 'Save a canvas chart card to Saved with a name, description and notes so it can be searched later.',
    input: chartSaveInput, risk: 'local-reversible', background: true,
    example: { cardId: exampleId, name: 'Monthly sales', description: 'Sales for Q1', notes: 'From the January export.' }, apply: canvas.save,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.open', description: 'Open a saved chart on the Playground canvas as a new card.',
    input: chartOpenInput, risk: 'local-reversible', background: true, example: { id: exampleId }, apply: canvas.open,
  }));
}
