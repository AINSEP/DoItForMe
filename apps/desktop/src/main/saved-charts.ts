import type { DatabaseSync } from 'node:sqlite';
import { chartChanges, chartData, chartSpec, type ChartChange, type ChartSpec, type SavedChart } from '../contracts/app-data.ts';
import { APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { viewChart } from '../contracts/view-catalog.ts';
import type { ViewStore } from './views/store.ts';
import { emptyInput, jsonOutput, command } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';

type Record = { id: string; spec: string; view_id: string | null; trashed_at: number | null };
type Ports = { db: DatabaseSync; changed: () => void; newId: () => string; views: ViewStore };

function prepareRecords({ db, newId }: Pick<Ports, 'db' | 'newId'>) {
  db.exec(`CREATE TABLE IF NOT EXISTS saved_visualizations (
    id TEXT PRIMARY KEY, spec TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    trashed_at INTEGER, view_id TEXT
  ) STRICT`);
  const columns = new Set(db.prepare('PRAGMA table_info(saved_visualizations)').all().map(({ name }) => name));
  if (!columns.has('trashed_at')) db.exec('ALTER TABLE saved_visualizations ADD COLUMN trashed_at INTEGER');
  if (!columns.has('view_id')) db.exec('ALTER TABLE saved_visualizations ADD COLUMN view_id TEXT');
  const read = db.prepare('SELECT * FROM saved_visualizations WHERE id = ?');
  const list = db.prepare('SELECT * FROM saved_visualizations WHERE trashed_at IS NULL ORDER BY rowid DESC');
  const find = db.prepare('SELECT id FROM saved_visualizations WHERE spec = ? AND trashed_at IS NULL ORDER BY rowid DESC LIMIT 1');
  const insert = db.prepare('INSERT INTO saved_visualizations (id, spec) VALUES (?, ?)');
  return {
    get: (id: string, action: ChartChange['action']) => {
      const record = read.get(id) as Record | undefined;
      if (!record || (record.trashed_at !== null && action !== 'restore')) throw new Error('This chart is unavailable.');
      return record;
    },
    list: (): SavedChart[] => (list.all() as Record[]).map(({ id, spec, view_id }) =>
      ({ id, spec: chartSpec.parse(JSON.parse(spec)), ...(view_id ? { viewId: view_id } : {}) })),
    find: (spec: string) => find.get(spec) as { id: string } | undefined,
    insert: (spec: string) => {
      const id = newId();
      insert.run(id, spec);
      return { id };
    },
  };
}

function pinChart({ db, views }: Pick<Ports, 'db' | 'views'>, record: Record, chart: ReturnType<typeof chartData>, title: string) {
  if (record.view_id) {
    const { id, revision } = views.get({ id: record.view_id }).view;
    views.mark({ id, revision }, true);
    return { id };
  }
  db.exec('BEGIN');
  try {
    const view = views.create({ draft: { spec: { title, root: 'chart',
      nodes: [{ id: 'chart', component: 'Chart', props: viewChart.parse({ ...chart, title }) }] }, bindings: [], params: {} },
    saved: true, pinned: true });
    db.prepare('UPDATE saved_visualizations SET view_id = ? WHERE id = ?').run(view.id, record.id);
    db.exec('COMMIT');
    return { id: view.id };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function changeChart(ports: Ports, records: ReturnType<typeof prepareRecords>, input: ChartChange) {
  const { db } = ports;
  const { id, action } = input;
  const record = records.get(id, action);
  if (action === 'trash' || action === 'restore') {
    db.prepare('UPDATE saved_visualizations SET trashed_at = ? WHERE id = ?').run(action === 'trash' ? Date.now() : null, id);
    return { id };
  }
  const chart = chartData(chartSpec.parse(JSON.parse(record.spec)));
  if (action === 'pin') return pinChart(ports, record, chart, input.title);
  const spec = JSON.stringify({ chart: { ...chart, title: input.title } } satisfies ChartSpec);
  if (action === 'duplicate') return records.insert(spec);
  db.prepare('UPDATE saved_visualizations SET spec = ? WHERE id = ?').run(spec, id);
  return { id };
}

export function registerSavedCharts(ports: Ports, registry: DesktopRegistry) {
  const records = prepareRecords(ports);
  registry.register(command({ output: jsonOutput,
    id: 'visualization.save', description: 'Save a chart to Playground.', input: chartSpec, risk: 'local-reversible',
    apply: (input) => {
      const spec = JSON.stringify(input);
      const record = records.find(spec);
      if (record) return record;
      const result = records.insert(spec);
      ports.changed();
      return result;
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.list', description: 'List saved Playground visualizations.', input: emptyInput, risk: 'read',
    apply: records.list, background: true,
  }));
  registry.register(command({ output: jsonOutput,
    id: 'visualization.change', description: 'Rename, duplicate, pin, trash or restore a Playground chart.',
    input: chartChanges, risk: 'local-reversible', background: true,
    riskFor: ({ action }, { actor }) => actor === 'agent' && action === 'trash' ? 'destructive' : 'local-reversible',
    revision: ({ id, action }) => JSON.stringify(records.get(id, action)),
    apply: (input) => {
      const result = changeChart(ports, records, input);
      ports.changed();
      return result;
    },
  }));
  return [
    { channel: APP_DATA_CHANNELS.saveChart, action: (input: unknown) => registry.invoke('visualization.save', chartSpec.parse(input), userCall()) },
    { channel: APP_DATA_CHANNELS.listCharts, action: () => registry.invoke('visualization.list', {}, userCall()) },
    { channel: APP_DATA_CHANNELS.changeChart, action: (input: unknown) => registry.invoke('visualization.change', chartChanges.parse(input), userCall()) },
  ];
}
