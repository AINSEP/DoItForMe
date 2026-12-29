import { openRoute } from '@difm/contracts/route-location';
import { operationError } from '@difm/contracts';
import { useState } from 'react';
import type { CanvasCommands, ChartStore, PlaygroundUi } from './ports.ts';
import { chartData, chartLabel, viewHash, type ChartChange, type ChartNotes, type SavedChart } from '@difm/contracts';
import { chartStyleName } from './NewChart.tsx';
import { chartHash } from './routes.ts';
import { canvasHash } from './Canvas.tsx';
import { useChartSearch } from './canvas-hooks.ts';
import { ChartNotesDialog } from './ChartNotesDialog.tsx';
import { viewFailureCopy } from '../../core/errors.ts';

type Change = (input: ChartChange) => Promise<boolean>;
type RowActions = { change: Change; open: (id: string) => void; edit: (saved: SavedChart) => void; busy: boolean };

function SavedRow({ ui, saved, actions }: { ui: PlaygroundUi; saved: SavedChart; actions: RowActions }) {
  const { t, IconButton } = ui;
  const { id } = saved;
  const { busy } = actions;
  const name = chartLabel(saved).slice(0, 120);
  const run = (input: ChartChange) => { void actions.change(input); };
  return <li className="difm-saved-row">
    <a className="difm-saved-name" href={chartHash(id)}>
      <strong>{name}</strong>
      <small>{saved.description ?? t(chartStyleName(chartData(saved.spec).style))}</small>
    </a>
    <div className="difm-saved-row-actions">
      <IconButton label={t('Open on canvas')} icon="layout-masonry-line" disabled={busy} onClick={() => actions.open(id)} />
      <IconButton label={t('Edit name and notes')} icon="edit-line" disabled={busy} onClick={() => actions.edit(saved)} />
      <IconButton label={t('Duplicate')} icon="file-copy-line" disabled={busy} onClick={() => run({ id, action: 'duplicate',
        title: t('{title} (copy)', { title: name.slice(0, 100) }).slice(0, 120) })} />
      <IconButton label={t('Pin as View')} icon="pushpin-line" disabled={busy} onClick={() => run({ id, action: 'pin', title: name })} />
      <IconButton label={t('Move to Trash')} icon="delete-bin-line" className="difm-icon-button difm-playground-trash"
        disabled={busy} onClick={() => run({ id, action: 'trash' })} />
    </div>
  </li>;
}

function ChartDetail({ ui, saved, open }: { ui: PlaygroundUi; saved: SavedChart; open: (id: string) => void }) {
  const { t, NumericChart, Glyph } = ui;
  return <div className="difm-playground-detail">
    <div className="difm-playground-actions">
      <a className="difm-button" href={chartHash()}><Glyph name="arrow-left-line" />{t('Back to saved charts')}</a>
      <button type="button" className="difm-button" onClick={() => open(saved.id)}><Glyph name="layout-masonry-line" />{t('Open on canvas')}</button>
      {saved.viewId && <a className="difm-button" href={viewHash(saved.viewId)}>{t('Open View')}</a>}
    </div>
    <div className="difm-card">
      <h2 className="difm-saved-detail-name">{chartLabel(saved)}</h2>
      {saved.description && <p>{saved.description}</p>}
      <NumericChart {...chartData(saved.spec)} />
      {saved.notes && <p className="difm-saved-notes">{saved.notes}</p>}
    </div>
  </div>;
}

export function useChartActions(bridge: ChartStore, refresh: () => void) {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trashed, setTrashed] = useState('');
  async function change(input: ChartChange) {
    setError(false);
    setBusy(true);
    try {
      const { id } = await bridge.changeChart(input);
      refresh();
      if (input.action === 'trash') setTrashed(id);
      if (input.action === 'restore') setTrashed('');
      if (input.action === 'pin') openRoute(viewHash(id));
      return true;
    } catch (error) {
      if (error !== undefined) setError(true);
      return false;
    } finally { setBusy(false); }
  }
  return { error, busy, trashed, change };
}

function SavedResults({ ui, charts, failed, retry, actions }: { ui: PlaygroundUi; charts?: SavedChart[]; failed: boolean; retry: () => void; actions: RowActions }) {
  const { t } = ui;
  if (failed) return <><p role="alert">{t('Could not search saved charts.')}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></>;
  if (!charts) return <p role="status">{t('Searching…')}</p>;
  if (!charts.length) return <p role="status">{t('No saved charts match.')}</p>;
  return <ul className="difm-saved-list">{charts.map((saved) => <SavedRow ui={ui} key={saved.id} saved={saved} actions={actions} />)}</ul>;
}

function SavedList({ ui, canvas, charts, actions, useChartSearchHook = useChartSearch }: {
  ui: PlaygroundUi; canvas: CanvasCommands; charts: SavedChart[]; actions: Omit<RowActions, 'edit'>;
  useChartSearchHook?: typeof useChartSearch;
}) {
  const { t, EmptyState } = ui;
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<SavedChart>();
  const found = useChartSearchHook(canvas, query, charts);
  const saveNotes = async (notes: ChartNotes) => {
    if (!editing) return;
    const edit = { action: 'edit', id: editing.id, name: notes.name ?? '', description: notes.description, notes: notes.notes } as const;
    if (!await actions.change(edit)) throw new Error('The chart was not updated.');
  };
  if (!charts.length) return <EmptyState title={t('No saved charts')}
    action={<a className="difm-button" href={canvasHash}>{t('Go to the canvas')}</a>} />;
  return <>
    <input className="difm-saved-search" type="search" value={query} maxLength={200} onChange={(event) => setQuery(event.currentTarget.value)}
      aria-label={t('Search saved charts')} placeholder={t('Search names, descriptions and notes')} />
    <SavedResults ui={ui} charts={found.charts} failed={found.failed} retry={found.retry} actions={{ ...actions, edit: setEditing }} />
    {editing && <ChartNotesDialog ui={ui} title={t('Edit name and notes')} submitLabel={t('Save')} submit={saveNotes}
      close={() => setEditing(undefined)}
      initial={{ name: chartLabel(editing).slice(0, 120), description: editing.description, notes: editing.notes }} />}
  </>;
}

function useOpenOnCanvas(canvas: CanvasCommands) {
  const [failed, setFailed] = useState('');
  const open = (id: string) => {
    setFailed('');
    void canvas.open({ id }).then(() => { openRoute(canvasHash); })
      .catch((error: unknown) => setFailed(operationError({ error, fallback: viewFailureCopy.chartOpen })));
  };
  return { open, failed };
}

function SavedBody({ ui, charts, active, canvas, actions }: {
  ui: PlaygroundUi; charts: SavedChart[]; active: string; canvas: CanvasCommands; actions: Omit<RowActions, 'edit'>;
}) {
  const { t, EmptyState } = ui;
  if (!active) return <SavedList ui={ui} canvas={canvas} charts={charts} actions={actions} />;
  const saved = charts.find(({ id }) => id === active);
  return saved ? <ChartDetail ui={ui} saved={saved} open={actions.open} /> : <EmptyState title={t('This saved chart is unavailable.')}
    action={<a className="difm-button" href={chartHash()}>{t('Back to saved charts')}</a>} />;
}

export function SavedCharts({ ui, bridge, canvas, active, useOpenOnCanvasHook = useOpenOnCanvas }: {
  ui: PlaygroundUi; bridge: ChartStore; canvas: CanvasCommands; active: string; useOpenOnCanvasHook?: typeof useOpenOnCanvas;
}) {
  const { t } = ui;
  const { charts, notice, refresh } = ui.useSavedCharts();
  const { change, error, busy, trashed } = ui.useChartActions(bridge, refresh);
  const opener = useOpenOnCanvasHook(canvas);
  return <div className="difm-playground-saved">
    {notice && <div role="alert" className="difm-playground-status">
      <span>{t('Could not load saved visualizations.')}</span>
      <button type="button" className="difm-button" onClick={refresh}>{t('Retry')}</button>
    </div>}
    {error && <p role="alert">{t('Could not update this chart.')}</p>}
    {opener.failed && <p role="alert">{t(opener.failed)}</p>}
    {trashed && <div className="difm-playground-toast" role="status">{t('Chart moved to trash.')}
      <button type="button" className="difm-button" disabled={busy}
        onClick={() => void change({ action: 'restore', id: trashed })}>{t('Undo')}</button>
    </div>}
    {charts ? <SavedBody ui={ui} charts={charts} active={active} canvas={canvas} actions={{ change, busy, open: opener.open }} />
      : !notice && <p role="status">{t('Loading saved charts…')}</p>}
  </div>;
}
