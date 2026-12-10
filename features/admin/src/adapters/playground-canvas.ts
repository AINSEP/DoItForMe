import type { DatabaseSync } from 'node:sqlite';
import { chartSpec, type CanvasAdd, type CanvasCard, type CanvasMove, type ChartOpen, type ChartSave, type ChartSpec } from '@difm/contracts';
import type { createSavedCharts } from './saved-charts.ts';

type Row = { id: string; spec: string; saved_id: string | null; x: number; y: number; w: number; h: number; removed_at: number | null };
type Ports = { db: DatabaseSync; changed: () => void; newId: () => string; charts: ReturnType<typeof createSavedCharts> };
/** A new card spans half of the 24-column board. */
export const cardSize = { w: 12, h: 10 } as const;
const boardColumns = 24;

function card({ id, spec, saved_id, x, y, w, h }: Row): CanvasCard {
  return { id, spec: chartSpec.parse(JSON.parse(spec)), x, y, w, h, ...(saved_id ? { savedId: saved_id } : {}) };
}

type Box = Pick<CanvasCard, 'x' | 'y' | 'w' | 'h'>;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** First free slot: beside the last card when it fits, otherwise on a new row below everything. */
export function nextSlot(cards: readonly Box[], { w, h }: Pick<Box, 'w' | 'h'>) {
  const last = cards.at(-1);
  if (!last) return { x: 0, y: 0 };
  const beside = { x: last.x + last.w, y: last.y, w, h };
  if (beside.x + w <= boardColumns && !cards.some((item) => overlaps(item, beside))) return { x: beside.x, y: beside.y };
  return { x: 0, y: Math.max(...cards.map((item) => item.y + item.h)) };
}

function prepare(db: DatabaseSync) {
  const read = db.prepare('SELECT * FROM playground_canvas WHERE id = ?');
  return {
    all: () => (db.prepare('SELECT * FROM playground_canvas WHERE removed_at IS NULL ORDER BY rowid').all() as Row[]).map(card),
    get: (id: string, removed = false) => {
      const row = read.get(id) as Row | undefined;
      if (!row || (row.removed_at === null) === removed) throw new Error('This chart is not on the canvas.');
      return row;
    },
    insert: db.prepare('INSERT INTO playground_canvas (id, spec, saved_id, x, y, w, h) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    move: db.prepare('UPDATE playground_canvas SET x = ?, y = ?, w = ?, h = ? WHERE id = ?'),
    removed: db.prepare('UPDATE playground_canvas SET removed_at = ? WHERE id = ?'),
    link: db.prepare('UPDATE playground_canvas SET saved_id = ? WHERE id = ?'),
  };
}

export function createPlaygroundCanvas({ db, changed, newId, charts }: Ports) {
  const rows = prepare(db);
  const place = (spec: ChartSpec, at: Omit<CanvasAdd, 'spec'>, savedId: string | null) => {
    const w = at.w ?? cardSize.w;
    const h = at.h ?? cardSize.h;
    const slot = at.x === undefined || at.y === undefined ? nextSlot(rows.all(), { w, h }) : { x: at.x, y: at.y };
    const id = newId();
    rows.insert.run(id, JSON.stringify(spec), savedId, slot.x, slot.y, w, h);
    changed();
    return { id, ...slot, w, h };
  };
  const toggle = (id: string, remove: boolean) => {
    rows.get(id, !remove);
    rows.removed.run(remove ? Date.now() : null, id);
    changed();
    return { id };
  };
  return {
    list: () => ({ columns: boardColumns, cards: rows.all() }),
    add: ({ spec, ...at }: CanvasAdd) => place(spec, at, null),
    move: ({ id, x, y, w, h }: CanvasMove) => {
      const row = rows.get(id);
      rows.move.run(x, y, w ?? row.w, h ?? row.h, id);
      changed();
      return { id, x, y, w: w ?? row.w, h: h ?? row.h };
    },
    remove: ({ id }: { id: string }) => toggle(id, true),
    restore: ({ id }: { id: string }) => toggle(id, false),
    save: ({ cardId, ...notes }: ChartSave) => {
      const row = rows.get(cardId);
      const saved = charts.saveNamed({ spec: chartSpec.parse(JSON.parse(row.spec)), ...notes, ...(row.saved_id ? { savedId: row.saved_id } : {}) });
      rows.link.run(saved.id, cardId);
      changed();
      return { id: saved.id, cardId };
    },
    open: ({ id, x, y }: ChartOpen) => {
      const saved = charts.get(id);
      return { ...place(saved.spec, { x, y }, saved.id), savedId: saved.id };
    },
  };
}
