import { createCanvasHistory, type CanvasHistory } from './canvas-history.ts';
import { createHash } from 'node:crypto';
import { transaction } from '@difm/storage/transaction';
import { CommandRefusal, StaleInverseError, withCommandUndo } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';
import { chartData, chartSpec, type ChartChange, type ChartNotes, type ChartSearch, type ChartSpec, type SavedChart } from '@difm/contracts';

type Record = {
  id: string; spec: string; view_id: string | null; trashed_at: number | null;
  name?: string | null; description?: string | null; notes?: string | null;
};
export type NamedChart = { spec: ChartSpec; name: string; description?: string; notes?: string; savedId?: string };
export type ChartViews = {
  pinExisting: (id: string) => void;
  createPinned: (title: string, chart: ReturnType<typeof chartData>) => { id: string };
  /** Puts edited data into an already pinned view. The view keeps the name it was pinned under. */
  show: (id: string, chart: ReturnType<typeof chartData>) => void;
};
type Ports = { db: DatabaseSync; changed: () => void; newId: () => string; views: ChartViews };

function prepareRecords({ db, newId }: Pick<Ports, 'db' | 'newId'>) {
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
    list: (): SavedChart[] => (list.all() as Record[]).map(savedChart),
    find: (spec: string) => find.get(spec) as { id: string } | undefined,
    live: (id: string) => {
      const record = read.get(id) as Record | undefined;
      return record && record.trashed_at === null ? { id } : undefined;
    },
    insert: (spec: string) => {
      const id = newId();
      insert.run(id, spec);
      return { id };
    },
  };
}

function chartNotes({ name, description, notes }: Record): ChartNotes {
  return { ...(name ? { name } : {}), ...(description ? { description } : {}), ...(notes ? { notes } : {}) };
}

/** Names the data an edit was made against: any change to the stored spec changes it. */
const dataRevision = (spec: string) => createHash('sha256').update(spec).digest('hex').slice(0, 16);

function savedChart(record: Record): SavedChart {
  const { id, spec, view_id } = record;
  return { id, revision: dataRevision(spec), spec: chartSpec.parse(JSON.parse(spec)), ...(view_id ? { viewId: view_id } : {}), ...chartNotes(record) };
}

/** Every word must appear in the name, description, notes or chart title. */
export function searchCharts(charts: SavedChart[], { query, limit = 50 }: ChartSearch) {
  const words = (query ?? '').toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const text = ({ name, description, notes, spec }: SavedChart) =>
    [name, description, notes, chartData(spec).title].filter(Boolean).join(' ').toLocaleLowerCase();
  return charts.filter((chart) => words.every((word) => text(chart).includes(word))).slice(0, limit);
}

function writeNotes(db: DatabaseSync, id: string, { name, description, notes }: Omit<NamedChart, 'spec' | 'savedId'>) {
  db.prepare('UPDATE saved_visualizations SET name = ?, description = ?, notes = ? WHERE id = ?')
    .run(name, description || null, notes || null, id);
}

function pinChart({ db, views }: Pick<Ports, 'db' | 'views'>, record: Record, chart: ReturnType<typeof chartData>, title: string) {
  if (record.view_id) {
    views.pinExisting(record.view_id);
    return { id: record.view_id };
  }
  return transaction(db, () => {
    const view = views.createPinned(title, chart);
    db.prepare('UPDATE saved_visualizations SET view_id = ? WHERE id = ?').run(view.id, record.id);
    return { id: view.id };
  }, 'deferred');
}

/** Edits the data in place, so the same chart, its linked cards and its pinned view survive. Name and notes are left alone. */
function updateData({ db, changed, views, history }: Pick<Ports, 'db' | 'changed' | 'views'> & { history: CanvasHistory }, record: Record, { revision, chart }: Extract<ChartChange, { action: 'update' }>) {
  if (revision !== dataRevision(record.spec)) throw new CommandRefusal('CHANGED', 'This chart changed since it was read. Read it again before editing.');
  const next = chartSpec.safeParse({ chart });
  if (!next.success) throw new CommandRefusal('INPUT', next.error.issues[0]?.message ?? 'The chart data is invalid.');
  const spec = JSON.stringify(next.data);
  const cards = db.prepare('SELECT id, spec FROM playground_canvas WHERE saved_id = ?').all(record.id) as { id: string; spec: string }[];
  const saved = db.prepare('UPDATE saved_visualizations SET spec = ? WHERE id = ? AND spec = ? AND trashed_at IS NULL');
  const card = db.prepare('UPDATE playground_canvas SET spec = ? WHERE id = ? AND spec = ?');
  transaction(db, () => {
    saved.run(spec, record.id, record.spec);
    for (const previous of cards) card.run(spec, previous.id, previous.spec);
    if (record.view_id) views.show(record.view_id, chartData(next.data));
  }, 'deferred');
  /** Puts the saved chart back to one side of this edit, unless something else changed it since. */
  const swap = (undoing: boolean) => () => {
    const [from, to] = undoing ? [spec, record.spec] : [record.spec, spec];
    try {
      transaction(db, () => {
        if (!saved.run(to, record.id, from).changes) throw new StaleInverseError();
        for (const previous of cards) card.run(undoing ? previous.spec : spec, previous.id, undoing ? spec : previous.spec);
        if (record.view_id) views.show(record.view_id, chartData(chartSpec.parse(JSON.parse(to))));
      }, 'deferred');
    } catch (error) {
      if (error instanceof StaleInverseError) return false;
      throw error;
    }
    changed();
    return true;
  };
  // Only an edit that reached the canvas is a canvas step.
  const step = cards.length ? history.record('edit', swap(true), swap(false)) : undefined;
  return withCommandUndo({ id: record.id }, () => {
    if (step) history.take(step, 'undo');
    else if (!swap(true)()) throw new StaleInverseError();
  });
}

function changeChart(ports: Ports & { history: CanvasHistory }, records: ReturnType<typeof prepareRecords>, input: ChartChange) {
  const { db } = ports;
  const { id, action } = input;
  const record = records.get(id, action);
  if (action === 'edit') {
    writeNotes(db, id, input);
    return { id };
  }
  if (action === 'update') return updateData(ports, record, input);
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

export function createSavedCharts(ports: Ports) {
  const records = prepareRecords(ports);
  const history = createCanvasHistory(ports.newId);
  return {
    /** Canvas cards are copies of saved charts, so data edits and card moves share one history. */
    history,
    list: records.list,
    save: (input: ChartSpec) => {
      const spec = JSON.stringify(input);
      const existing = records.find(spec);
      if (existing) return existing;
      const result = records.insert(spec);
      ports.changed();
      return result;
    },
    get: (id: string) => savedChart(records.get(id, 'edit')),
    title: (id: string) => {
      const chart = savedChart(records.get(id, 'edit'));
      return chart.name ?? chartData(chart.spec).title;
    },
    search: (input: ChartSearch) => searchCharts(records.list(), input),
    saveNamed: ({ spec, savedId, ...notes }: NamedChart) => {
      const result = (savedId ? records.live(savedId) : undefined) ?? records.insert(JSON.stringify(spec));
      writeNotes(ports.db, result.id, notes);
      ports.changed();
      return result;
    },
    change: (input: ChartChange) => {
      const result = changeChart({ ...ports, history }, records, input);
      ports.changed();
      return result;
    },
    revision: ({ id, action }: ChartChange) => JSON.stringify(records.get(id, action)),
  };
}
