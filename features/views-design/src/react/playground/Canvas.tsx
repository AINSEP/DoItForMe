import { useCallback, useRef, useState, type ReactNode, type RefObject } from 'react';
import { chartData, type CanvasCard, type ChartNotes, type SavedChart } from '@difm/contracts';
import type { CanvasCommands, PlaygroundUi } from './ports.ts';
import { boardRows, freePlace, rowHeight, type Place } from '../../core/canvas-grid.ts';
import { useCanvasCards, useCardDrag, useHistoryKeys, useToast, type HistoryDirection, type Toast } from './canvas-hooks.ts';
import { ChartNotesDialog } from './ChartNotesDialog.tsx';

export const canvasHash = '#/playground?tab=canvas';

type CardActions = { commit: (card: CanvasCard, next: Place) => void; save: (card: CanvasCard) => void; trash: (card: CanvasCard) => void };

function CanvasTile({ ui, card, columns, board, actions, useCardDragHook = useCardDrag }: {
  ui: PlaygroundUi; card: CanvasCard; columns: number; board: RefObject<HTMLDivElement | null>; actions: CardActions;
  useCardDragHook?: typeof useCardDrag;
}) {
  const { t, NumericChart, IconButton, Glyph } = ui;
  const drag = useCardDragHook({ place: card, columns, board, commit: (next) => actions.commit(card, next) });
  const { x, y, w, h } = drag.shown;
  const chart = chartData(card.spec);
  const title = chart.title ?? t('Chart');
  const style = { left: `${(x / columns) * 100}%`, width: `${(w / columns) * 100}%`, top: y * rowHeight, height: h * rowHeight };
  return <article className="difm-canvas-card" style={style} data-dragging={drag.dragging || undefined} aria-label={title}>
    <header className="difm-canvas-card-head">
      <button type="button" className="difm-canvas-grip" {...drag.handlers('move')} onKeyDown={drag.key}
        aria-label={t('Move {title}. Arrow keys move it, Shift and arrow keys resize it.', { title })} title={t('Drag to move')}>
        <Glyph name="draggable" />
      </button>
      <strong>{title}</strong>
      <div className="difm-canvas-card-actions">
        <IconButton label={card.savedId ? t('Update saved chart') : t('Save chart')}
          icon={card.savedId ? 'bookmark-fill' : 'bookmark-line'} onClick={() => actions.save(card)} />
        <IconButton label={t('Remove from canvas')} icon="delete-bin-line" onClick={() => actions.trash(card)} />
      </div>
    </header>
    <div className="difm-canvas-card-body"><NumericChart {...chart} /></div>
    <span className="difm-canvas-resize" aria-hidden="true" title={t('Drag to resize')} {...drag.handlers('resize')} />
  </article>;
}

export function CanvasToast({ ui, toast, hide }: { ui: PlaygroundUi; toast?: Toast; hide: () => void }) {
  const { t, IconButton } = ui;
  if (!toast) return null;
  const undo = toast.undo;
  return <div className="difm-playground-toast" role="status">
    <span>{toast.message}</span>
    {undo && <button type="button" className="difm-button" onClick={() => { hide(); void undo(); }}>{t('Undo')}</button>}
    <IconButton label={t('Dismiss')} icon="close-line" onClick={hide} />
  </div>;
}

const historyText = {
  undo: { empty: 'Nothing to undo.', changed: 'Not undone. This chart changed since then.', failed: 'Could not undo.' },
  redo: { empty: 'Nothing to redo.', changed: 'Not redone. This chart changed since then.', failed: 'Could not redo.' },
} as const;

type ShowToast = ReturnType<typeof useToast>['show'];
const showFailure = (show: ShowToast, message: string) => () => show({ message });

function useCardActions(ui: PlaygroundUi, canvas: CanvasCommands, cards: CanvasCard[], place: (id: string, next: Place) => void) {
  const { t } = ui;
  const toasts = useToast();
  const [saving, setSaving] = useState<CanvasCard>();
  const fail = (message: string) => showFailure(toasts.show, message);
  const actions: CardActions = {
    commit: (card, dropped) => {
      const next = freePlace(dropped, cards.filter(({ id }) => id !== card.id));
      place(card.id, next);
      void canvas.move({ id: card.id, ...next }).catch(fail(t('Could not move this chart.')));
    },
    save: setSaving,
    trash: (card) => {
      void canvas.remove({ id: card.id }).then(() => toasts.show({
        message: t('Chart removed from the canvas.'), undo: () => canvas.restore({ id: card.id }),
      })).catch(fail(t('Could not remove this chart.')));
    },
  };
  const { show, hide } = toasts;
  const travel = useCallback((direction: HistoryDirection) => {
    const text = historyText[direction];
    void canvas[direction]().then(({ status }) => {
      if (status === 'empty' || status === 'changed') show({ message: t(text[status]) });
      else hide();
    }).catch(showFailure(show, t(text.failed)));
  }, [canvas, t, show, hide]);
  useHistoryKeys(travel);
  const saveNotes = async (notes: ChartNotes) => {
    if (!saving) return;
    await canvas.save({ cardId: saving.id, name: notes.name ?? '', description: notes.description, notes: notes.notes });
    toasts.show({ message: t('Saved as {name}.', { name: notes.name ?? '' }) });
  };
  return { actions, travel, toasts, saving, saveNotes, closeSave: () => setSaving(undefined) };
}

/** Re-saving a card starts from its saved name and notes, so an update never blanks them. */
function savedNotes(card: CanvasCard, charts?: SavedChart[]): ChartNotes {
  const saved = card.savedId ? charts?.find(({ id }) => id === card.savedId) : undefined;
  return saved ? { name: saved.name ?? chartData(saved.spec).title, description: saved.description, notes: saved.notes }
    : { name: chartData(card.spec).title };
}

export function CanvasBoard({ ui, canvas, children, useCanvasCardsHook = useCanvasCards, useCardActionsHook = useCardActions }: {
  ui: PlaygroundUi; canvas: CanvasCommands; children?: ReactNode;
  useCanvasCardsHook?: typeof useCanvasCards; useCardActionsHook?: typeof useCardActions;
}) {
  const { t, EmptyState, IconButton } = ui;
  const { board, failed, place, retry } = useCanvasCardsHook(canvas);
  const { actions, travel, toasts, saving, saveNotes, closeSave } = useCardActionsHook(ui, canvas, board?.cards ?? [], place);
  const { charts } = ui.useSavedCharts();
  const ref = useRef<HTMLDivElement>(null);
  if (!board) return failed ? <><p role="alert">{t('Could not load the canvas.')}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></> : <p role="status">{t('Loading the canvas…')}</p>;
  const { columns, cards } = board;
  return <div className="difm-playground-canvas">
    <div className="difm-canvas-history">
      <IconButton label={t('Undo')} icon="arrow-go-back-line" onClick={() => travel('undo')} />
      <IconButton label={t('Redo')} icon="arrow-go-forward-line" onClick={() => travel('redo')} />
    </div>
    {cards.length ? <div ref={ref} className="difm-canvas-board" style={{ height: boardRows(cards) * rowHeight }}>
      {cards.map((card) => <CanvasTile key={card.id} ui={ui} card={card} columns={columns} board={ref} actions={actions} />)}
    </div> : <EmptyState title={t('The canvas is empty')}
      action={<a className="difm-button" href="#/playground?tab=manual">{t('Make a chart')}</a>} />}
    {saving && <ChartNotesDialog ui={ui} title={saving.savedId ? t('Update saved chart') : t('Save chart')}
      initial={savedNotes(saving, charts)} submitLabel={t('Save')} submit={saveNotes} close={closeSave} />}
    <CanvasToast ui={ui} toast={toasts.toast} hide={toasts.hide} />
    {children}
  </div>;
}
