import type { DatabaseSync } from 'node:sqlite';
import { withCommandUndo } from '@difm/commands';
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
const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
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
    row: (id: string) => read.get(id) as Row | undefined,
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

type History = ReturnType<typeof createSavedCharts>['history'];
type Step = ReturnType<History['record']>;
const undoable = <T extends object>(history: History, output: T, step: Step) => withCommandUndo(output, () => history.take(step, 'undo'));

/** The writes behind undo and redo. Each returns false when the card is no longer how the step left it. */
function replays(rows: ReturnType<typeof prepare>, changed: () => void) {
  return {
    /** Puts a card on the board or takes it off, if it is still the other way round. */
    show: (id: string, shown: boolean) => () => {
      const row = rows.row(id);
      if (!row || (row.removed_at === null) === shown) return false;
      rows.removed.run(shown ? null : Date.now(), id);
      changed();
      return true;
    },
    shift: (id: string, from: Box, to: Box) => () => {
      const row = rows.row(id);
      if (!row || row.removed_at !== null || !sameBox(row, from)) return false;
      rows.move.run(to.x, to.y, to.w, to.h, id);
      changed();
      return true;
    },
  };
}

/** Taking a card off the board and putting it back. */
function presence(rows: ReturnType<typeof prepare>, history: History, show: ReturnType<typeof replays>['show']) {
  const removals = new Map<string, Step>();
  return {
    remove: ({ id }: { id: string }) => {
      rows.get(id);
      show(id, false)();
      const step = history.record('remove', show(id, true), show(id, false));
      removals.set(id, step);
      return undoable(history, { id }, step);
    },
    restore: ({ id }: { id: string }) => {
      rows.get(id, true);
      const removal = removals.get(id);
      // Restoring the card that was just removed is an undo, so Redo removes it again.
      if (removal && removal === history.latest()) {
        history.take(removal, 'undo');
        return withCommandUndo({ id }, () => history.take(removal, 'redo'));
      }
      show(id, true)();
      return undoable(history, { id }, history.record('restore', show(id, false), show(id, true)));
    },
  };
}

export function createPlaygroundCanvas({ db, changed, newId, charts }: Ports) {
  const rows = prepare(db);
  const { history } = charts;
  const { show, shift } = replays(rows, changed);
  const place = (spec: ChartSpec, at: Omit<CanvasAdd, 'spec'>, savedId: string | null) => {
    const w = at.w ?? cardSize.w;
    const h = at.h ?? cardSize.h;
    const slot = at.x === undefined || at.y === undefined ? nextSlot(rows.all(), { w, h }) : { x: at.x, y: at.y };
    const id = newId();
    rows.insert.run(id, JSON.stringify(spec), savedId, slot.x, slot.y, w, h);
    changed();
    return { card: { id, ...slot, w, h }, step: history.record('add', show(id, false), show(id, true)) };
  };
  return {
    list: () => ({ columns: boardColumns, cards: rows.all() }),
    add: ({ spec, ...at }: CanvasAdd) => {
      const { card, step } = place(spec, at, null);
      return undoable(history, card, step);
    },
    move: ({ id, x, y, w, h }: CanvasMove) => {
      const { x: oldX, y: oldY, w: oldW, h: oldH } = rows.get(id);
      const from = { x: oldX, y: oldY, w: oldW, h: oldH };
      const to = { x, y, w: w ?? oldW, h: h ?? oldH };
      // A drop back onto the same cells is not a change, so it is not an undo step.
      if (sameBox(from, to)) return withCommandUndo({ id, ...to }, () => {});
      rows.move.run(to.x, to.y, to.w, to.h, id);
      changed();
      return undoable(history, { id, ...to }, history.record('move', shift(id, to, from), shift(id, from, to)));
    },
    ...presence(rows, history, show),
    undo: () => history.undo(),
    redo: () => history.redo(),
    save: ({ cardId, ...notes }: ChartSave) => {
      const row = rows.get(cardId);
      const saved = charts.saveNamed({ spec: chartSpec.parse(JSON.parse(row.spec)), ...notes, ...(row.saved_id ? { savedId: row.saved_id } : {}) });
      rows.link.run(saved.id, cardId);
      changed();
      return { id: saved.id, cardId };
    },
    open: ({ id, x, y }: ChartOpen) => {
      const saved = charts.get(id);
      const { card, step } = place(saved.spec, { x, y }, saved.id);
      return undoable(history, { ...card, savedId: saved.id }, step);
    },
  };
}
