import { createMappedChartStore, type ChartRecordMapping, type ChartMetadataPatch, type VisualizationSnapshot, type ChartStore } from '@jini-ai/agentic/core';
import { createCanvasHistory, type CanvasHistory } from './canvas-history.ts';
import { createHash } from 'node:crypto';
import { transaction } from '@difm/storage/transaction';
import { CommandRefusal, StaleInverseError, withCommandUndo } from '@difm/commands';
import type { DatabaseSync } from 'node:sqlite';
import { chartData, chartLabel, chartSpec, type ChartChange, type ChartNotes, type ChartSearch, type ChartSpec, type SavedChart } from '@difm/contracts';

type Record = {
  id: string; spec: string; created_at?: number; view_id: string | null; trashed_at: number | null;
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

type ChartPorts = Ports & { history: CanvasHistory };
type Records = ReturnType<typeof prepareRecords>;
type Patch = ChartMetadataPatch & { snapshot?: VisualizationSnapshot; pinned?: boolean; trashed?: boolean };

// Carry the original spec alongside the provider projection. Legacy pie charts have a different wire shape.
function snapshot(spec: ChartSpec) {
  const { style, rows, title, series, comparisonSeries } = chartData(spec);
  return { kind: 'chart' as const, spec: {
    kind: style, title, data: rows, categoryKey: 'name', native: spec,
    series: [{ key: 'value', label: series }, ...(comparisonSeries ? [{ key: 'comparison', label: comparisonSeries }] : [])],
  } };
}

function nativeSpec(value: VisualizationSnapshot) {
  if (value.kind !== 'chart' || !('native' in value.spec)) throw new Error('Expected a saved chart.');
  return chartSpec.parse(value.spec.native);
}

const mapping: ChartRecordMapping<Record, string, Patch> = {
  read(row) {
    const chart = savedChart(row);
    const createdAt = new Date((row.created_at ?? 0) * 1000).toISOString();
    return { id: row.id, revision: dataRevision(row.spec), title: chartLabel(chart), snapshot: snapshot(chart.spec),
      ...chartNotes(row), pinned: Boolean(row.view_id), trashed: row.trashed_at !== null, createdAt, updatedAt: createdAt };
  },
  create: ({ snapshot, title }) => JSON.stringify({ chart: { ...chartData(nativeSpec(snapshot)), title } }),
  patch: (_row, patch) => patch,
};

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

// The command owns its before-image. Undoing one edit must never consume a later edit's history.
function chartWrite(ports: ChartPorts, records: Records, input: ChartChange) {
  let previous: Record | undefined;
  let undo: (() => void) | undefined;
  let view: string | undefined;
  const store = createMappedChartStore({ mapping, records: {
    get: async ({ id }) => records.read(id) ?? null,
    list: async ({ cursor, limit }) => {
      const offset = Number(cursor ?? 0);
      const rows = records.rows();
      const end = offset + limit;
      return { items: rows.slice(offset, end), nextCursor: rows.length > end ? String(end) : null };
    },
    insert: async ({ id, row }) => records.get(records.insert(row, id).id, 'edit'),
    write: async ({ id, expectedRevision }, edit) => transaction(ports.db, () => {
      const current = records.get(id, input.action);
      if (dataRevision(current.spec) !== expectedRevision) return null;
      const write = edit({ current, previous });
      if (!write) return null;
      if (write.kind === 'duplicate') return records.get(records.insert(write.row, write.id).id, 'edit');
      if (write.kind === 'restore') {
        if (!undo || write.previous !== previous) return null;
        undo();
        undo = undefined;
      } else {
        previous = current;
        ({ undo, view } = patchRecord(ports, current, write.patch, input.action === 'pin' ? input.title : ''));
      }
      return records.get(id, 'restore');
    }),
  } });
  return { store, result: (id: string) => ({ id: view ?? id }) };
}

function replaceChart(store: ChartStore, records: Records, input: Extract<ChartChange, { action: 'update' }>, changed: () => void) {
  const { id, revision } = input;
  const next = chartSpec.safeParse({ chart: input.chart });
  if (!next.success) throw new CommandRefusal('INPUT', next.error.issues[0]?.message ?? 'The chart data is invalid.');
  const key = { id, scope: 'saved_visualizations', expectedRevision: revision, now: new Date().toISOString() };
  return store.replace!({ ...key, snapshot: snapshot(next.data) }).then((saved) => {
    if (!saved) throw new StaleInverseError();
    changed();
    return withCommandUndo({ id }, () => {
      if (!records.live(id) || dataRevision(records.get(id, 'edit').spec) !== saved.revision) throw new StaleInverseError();
      return store.undo!({ ...key, expectedRevision: saved.revision }).then((restored) => {
        if (!restored) throw new StaleInverseError();
      });
    });
  });
}

function changeChart(ports: ChartPorts, records: Records, input: ChartChange) {
  const { id, action } = input;
  const expectedRevision = dataRevision(records.get(id, action).spec);
  const key = { id, scope: 'saved_visualizations', expectedRevision, now: new Date().toISOString() };
  const { store, result } = chartWrite(ports, records, input);
  if (action === 'update') {
    if (input.revision !== expectedRevision) throw new CommandRefusal('CHANGED', 'This chart changed since it was read. Read it again before editing.');
    return replaceChart(store, records, input, ports.changed);
  }
  // The mapped store accepts the full host metadata limits, including 4,000-character notes.
  const written = action === 'edit' ? store.editMetadata!({ ...key, patch: {
    name: input.name, description: input.description || null, notes: input.notes || null,
  } }) : store.change({ ...key, ...chartAction(ports, input) });
  return written.then((saved) => {
    if (!saved) throw new StaleInverseError();
    ports.changed();
    return result(saved.id);
  });
}

function chartAction(ports: Ports, input: Exclude<ChartChange, { action: 'edit' | 'update' }>) {
  const kind = input.action;
  if (kind === 'duplicate') return { change: { kind, title: input.title } as const, duplicateId: ports.newId() };
  if (kind === 'rename') return { change: { kind, title: input.title } as const };
  if (kind === 'pin') return { change: { kind, pinned: true } as const };
  return { change: { kind } };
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
    change: (input: ChartChange) => changeChart({ ...ports, history }, records, input),
    revision: ({ id, action }: ChartChange) => JSON.stringify(records.get(id, action)),
  };
}
