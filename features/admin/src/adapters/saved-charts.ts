import { changeChart, savedChart, nativeSpec, type ChartRow as Record, type Patch, type Ports, type ChartPorts } from './mapped-charts.ts';
import { createCanvasHistory } from './canvas-history.ts';
import { transaction } from '@difm/storage/transaction';
import { StaleInverseError } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';
import { chartData, chartLabel, chartSpec, type ChartChange, type ChartSearch, type ChartSpec, type SavedChart } from '@difm/contracts';

export type NamedChart = { spec: ChartSpec; name: string; description?: string; notes?: string; savedId?: string };
export type { ChartViews } from './mapped-charts.ts';

function prepareRecords({ db, newId }: Pick<Ports, 'db' | 'newId'>) {
  const read = db.prepare('SELECT * FROM saved_visualizations WHERE id = ?');
  const list = db.prepare('SELECT * FROM saved_visualizations WHERE trashed_at IS NULL ORDER BY rowid DESC');
  const find = db.prepare('SELECT id FROM saved_visualizations WHERE spec = ? AND trashed_at IS NULL ORDER BY rowid DESC LIMIT 1');
  const insert = db.prepare('INSERT INTO saved_visualizations (id, spec) VALUES (?, ?)');
  return {
    read: (id: string) => read.get(id) as Record | undefined,
    rows: () => list.all() as Record[],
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
    insert: (spec: string, id = newId()) => {
      insert.run(id, spec);
      return { id };
    },
  };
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
function updateData({ db, changed, views, history }: ChartPorts, record: Record, spec: string) {
  const cards = db.prepare('SELECT id, spec FROM playground_canvas WHERE saved_id = ?').all(record.id) as { id: string; spec: string }[];
  const saved = db.prepare('UPDATE saved_visualizations SET spec = ? WHERE id = ? AND spec = ? AND trashed_at IS NULL');
  const card = db.prepare('UPDATE playground_canvas SET spec = ? WHERE id = ? AND spec = ?');
  transaction(db, () => {
    if (!saved.run(spec, record.id, record.spec).changes) throw new StaleInverseError();
    for (const previous of cards) card.run(spec, previous.id, previous.spec);
    if (record.view_id) views.show(record.view_id, chartData(chartSpec.parse(JSON.parse(spec))));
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
  return () => {
    if (step) history.take(step, 'undo');
    else if (!swap(true)()) throw new StaleInverseError();
  };
}

function patchRecord(ports: ChartPorts, row: Record, patch: Patch, pinTitle: string) {
  const { db } = ports;
  if (patch.snapshot) return { undo: updateData(ports, row, JSON.stringify(nativeSpec(patch.snapshot))) };
  if (patch.pinned) return { view: pinChart(ports, row, chartData(savedChart(row).spec), pinTitle).id };
  if (patch.trashed !== undefined) {
    db.prepare('UPDATE saved_visualizations SET trashed_at = ? WHERE id = ?').run(patch.trashed ? Date.now() : null, row.id);
  } else if (patch.title !== undefined) {
    const spec = JSON.stringify({ chart: { ...chartData(savedChart(row).spec), title: patch.title } });
    db.prepare('UPDATE saved_visualizations SET spec = ? WHERE id = ?').run(spec, row.id);
  } else if (patch.name) {
    writeNotes(db, row.id, { name: patch.name, description: patch.description ?? undefined, notes: patch.notes ?? undefined });
  }
  return {};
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
    title: (id: string) => chartLabel(savedChart(records.get(id, 'edit'))),
    search: (input: ChartSearch) => searchCharts(records.list(), input),
    saveNamed: ({ spec, savedId, ...notes }: NamedChart) => {
      const result = (savedId ? records.live(savedId) : undefined) ?? records.insert(JSON.stringify(spec));
      writeNotes(ports.db, result.id, notes);
      ports.changed();
      return result;
    },
    change: (input: ChartChange) => changeChart(patchRecord, { ...ports, history }, records, input),
    revision: ({ id, action }: ChartChange) => JSON.stringify(records.get(id, action)),
  };
}
