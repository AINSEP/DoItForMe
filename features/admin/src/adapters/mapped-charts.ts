import { createMappedChartStore, type ChartRecordMapping, type ChartMetadataPatch, type VisualizationSnapshot, type ChartStore } from '@jini-ai/agentic/core';
import { createHash } from 'node:crypto';
import { transaction } from '@difm/storage/transaction';
import { CommandRefusal, StaleInverseError, withCommandUndo } from '@difm/commands';
import { chartData, chartLabel, chartSpec, type ChartChange, type ChartNotes, type ChartSpec, type SavedChart } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import type { CanvasHistory } from './canvas-history.ts';

export type ChartViews = {
  pinExisting: (id: string) => void;
  createPinned: (title: string, chart: ReturnType<typeof chartData>) => { id: string };
  /** Puts edited data into an already pinned view. The view keeps the name it was pinned under. */
  show: (id: string, chart: ReturnType<typeof chartData>) => void;
};
export type Ports = { db: DatabaseSync; changed: () => void; newId: () => string; views: ChartViews };

export type ChartPorts = Ports & { history: CanvasHistory };
type Records = {
  read(id: string): ChartRow | undefined;
  rows(): ChartRow[];
  get(id: string, action: ChartChange['action']): ChartRow;
  live(id: string): { id: string } | undefined;
  insert(spec: string, id?: string): { id: string };
};

export type ChartRow = {
  id: string; spec: string; created_at?: number; view_id: string | null; trashed_at: number | null;
  name?: string | null; description?: string | null; notes?: string | null;
};
function chartNotes({ name, description, notes }: ChartRow): ChartNotes {
  return { ...(name ? { name } : {}), ...(description ? { description } : {}), ...(notes ? { notes } : {}) };
}

/** Names the data an edit was made against: any change to the stored spec changes it. */
const dataRevision = (spec: string) => createHash('sha256').update(spec).digest('hex').slice(0, 16);

export function savedChart(record: ChartRow): SavedChart {
  const { id, spec, view_id } = record;
  return { id, revision: dataRevision(spec), spec: chartSpec.parse(JSON.parse(spec)), ...(view_id ? { viewId: view_id } : {}), ...chartNotes(record) };
}

export type Patch = ChartMetadataPatch & { snapshot?: VisualizationSnapshot; pinned?: boolean; trashed?: boolean };

// Carry the original spec alongside the provider projection. Legacy pie charts have a different wire shape.
function snapshot(spec: ChartSpec) {
  const { style, rows, title, series, comparisonSeries } = chartData(spec);
  return { kind: 'chart' as const, spec: {
    kind: style, title, data: rows, categoryKey: 'name', native: spec,
    series: [{ key: 'value', label: series }, ...(comparisonSeries ? [{ key: 'comparison', label: comparisonSeries }] : [])],
  } };
}

export function nativeSpec(value: VisualizationSnapshot) {
  if (value.kind !== 'chart' || !('native' in value.spec)) throw new Error('Expected a saved chart.');
  return chartSpec.parse(value.spec.native);
}

const mapping: ChartRecordMapping<ChartRow, string, Patch> = {
  read(row) {
    const chart = savedChart(row);
    const createdAt = new Date((row.created_at ?? 0) * 1000).toISOString();
    return { id: row.id, revision: dataRevision(row.spec), title: chartLabel(chart), snapshot: snapshot(chart.spec),
      ...chartNotes(row), pinned: Boolean(row.view_id), trashed: row.trashed_at !== null, createdAt, updatedAt: createdAt };
  },
  create: ({ snapshot, title }) => JSON.stringify({ chart: { ...chartData(nativeSpec(snapshot)), title } }),
  patch: (_row, patch) => patch,
};

// The command owns its before-image. Undoing one edit must never consume a later edit's history.
type ApplyPatch = (ports: ChartPorts, row: ChartRow, patch: Patch, pinTitle: string) => { undo?: () => void; view?: string };
function chartWrite(patchRecord: ApplyPatch, ports: ChartPorts, records: Records, input: ChartChange) {
  let previous: ChartRow | undefined;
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

export function changeChart(patchRecord: ApplyPatch, ports: ChartPorts, records: Records, input: ChartChange) {
  const { id, action } = input;
  const expectedRevision = dataRevision(records.get(id, action).spec);
  const key = { id, scope: 'saved_visualizations', expectedRevision, now: new Date().toISOString() };
  const { store, result } = chartWrite(patchRecord, ports, records, input);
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

function chartAction(ports: ChartPorts, input: Exclude<ChartChange, { action: 'edit' | 'update' }>) {
  const kind = input.action;
  if (kind === 'duplicate') return { change: { kind, title: input.title } as const, duplicateId: ports.newId() };
  if (kind === 'rename') return { change: { kind, title: input.title } as const };
  if (kind === 'pin') return { change: { kind, pinned: true } as const };
  return { change: { kind } };
}
