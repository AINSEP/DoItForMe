import { useState, type FormEvent } from 'react';
import type { ChartStore, PlaygroundUi } from './ports.ts';
import { chartData, viewHash, type ChartChange, type SavedChart } from '@difm/contracts';
import { chartStyleName } from './NewChart.tsx';

import { chartHash } from './routes.ts';

type Change = (input: ChartChange) => Promise<boolean>;
const displayTitle = (saved: SavedChart) => {
  const { title, rows } = chartData(saved.spec);
  return title ?? rows.map(({ name }) => name).join(', ');
};

function RenameChart({ ui, saved, change, close }: { ui: PlaygroundUi; saved: SavedChart; change: Change; close: () => void }) {
  const { t } = ui;
  const [title, setTitle] = useState(displayTitle(saved).slice(0, 120));
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    if (await change({ id: saved.id, action: 'rename', title })) close();
    else setBusy(false);
  }
  return <form className="difm-playground-rename" onSubmit={(event) => void submit(event)}>
    <label>{t('Chart title')}<input value={title} onChange={(event) => setTitle(event.currentTarget.value)}
      autoFocus maxLength={120} required /></label>
    <div className="difm-playground-actions">
      <button type="submit" className="difm-button is-primary" disabled={busy}>{t('Rename')}</button>
      <button type="button" className="difm-button" onClick={close} disabled={busy}>{t('Cancel')}</button>
    </div>
  </form>;
}

function CardActions({ ui, saved, change, rename, busy }: { ui: PlaygroundUi; saved: SavedChart; change: Change; rename: () => void; busy: boolean }) {
  const { t, Glyph } = ui;
  const { id } = saved;
  const title = displayTitle(saved).slice(0, 120);
  const run = (input: ChartChange) => { void change(input); };
  return <div className="difm-playground-actions">
    <button type="button" className="difm-button" onClick={rename} disabled={busy}><Glyph name="edit-line" />{t('Rename')}</button>
    <button type="button" className="difm-button" disabled={busy} onClick={() => run({ id, action: 'duplicate',
      title: t('{title} (copy)', { title: title.slice(0, 100) }).slice(0, 120) })}><Glyph name="file-copy-line" />{t('Duplicate')}</button>
    <button type="button" className="difm-button" disabled={busy} onClick={() => run({ id, action: 'pin', title })}>
      <Glyph name="pushpin-line" />{t('Pin as View')}</button>
    <button type="button" className="difm-button difm-playground-trash" disabled={busy} onClick={() => run({ id, action: 'trash' })}>
      <Glyph name="delete-bin-line" />{t('Move to Trash')}</button>
  </div>;
}

function SavedChartCard({ ui, saved, change, busy }: { ui: PlaygroundUi; saved: SavedChart; change: Change; busy: boolean }) {
  const { t, NumericChart, Glyph } = ui;
  const [renaming, edit] = useState(false);
  const chart = chartData(saved.spec);
  return <article className="difm-card difm-playground-tile">
    <a className="difm-playground-thumbnail" href={chartHash(saved.id)} aria-label={t('Open {title}', { title: displayTitle(saved) })}>
      <NumericChart {...chart} compact />
      <span className="difm-playground-caption"><strong>{displayTitle(saved)}</strong>
        <small>{t(chartStyleName(chart.style))}</small></span>
      <Glyph name="arrow-right-up-line" />
    </a>
    {renaming ? <RenameChart ui={ui} saved={saved} change={change} close={() => edit(false)} />
      : <CardActions ui={ui} saved={saved} change={change} rename={() => edit(true)} busy={busy} />}
  </article>;
}

function ChartDetail({ ui, saved }: { ui: PlaygroundUi; saved: SavedChart }) {
  const { t, NumericChart, Glyph } = ui;
  return <div className="difm-playground-detail">
    <div className="difm-playground-actions">
      <a className="difm-button" href={chartHash()}><Glyph name="arrow-left-line" />{t('Back to saved charts')}</a>
      {saved.viewId && <a className="difm-button" href={viewHash(saved.viewId)}>{t('Open View')}</a>}
    </div>
    <div className="difm-card"><NumericChart {...chartData(saved.spec)} /></div>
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
      if (input.action === 'pin') location.hash = viewHash(id);
      return true;
    } catch (error) {
      if (error !== undefined) setError(true);
      return false;
    } finally { setBusy(false); }
  }
  return { error, busy, trashed, change };
}

function SavedGrid({ ui, charts, active, busy, change }: { ui: PlaygroundUi; charts: SavedChart[]; active: string; busy: boolean; change: Change }) {
  const { t, EmptyState } = ui;
  if (active) {
    const saved = charts.find(({ id }) => id === active);
    return saved ? <ChartDetail ui={ui} saved={saved} /> : <EmptyState title={t('This saved chart is unavailable.')}
      action={<a className="difm-button" href={chartHash()}>{t('Back to saved charts')}</a>} />;
  }
  if (!charts.length) return <EmptyState title={t('No saved charts')} action={<a className="difm-button" href="#/playground?tab=new">{t('Create a chart')}</a>} />;
  return <div className="difm-playground-grid">{charts.map((saved) =>
    <SavedChartCard ui={ui} key={saved.id} saved={saved} busy={busy} change={change} />)}</div>;
}

export function SavedCharts({ ui, bridge, active }: { ui: PlaygroundUi; bridge: ChartStore; active: string }) {
  const { t } = ui;
  const { charts, notice, refresh } = ui.useSavedCharts();
  const { change, error, busy, trashed } = ui.useChartActions(bridge, refresh);
  return <div className="difm-playground-saved">
    {notice && <div role="alert" className="difm-playground-status">
      <span>{t('Could not load saved visualizations.')}</span>
      <button type="button" className="difm-button" onClick={refresh}>{t('Retry')}</button>
    </div>}
    {error && <p role="alert">{t('Could not update this chart.')}</p>}
    {trashed && <div className="difm-playground-status" role="status">{t('Chart moved to trash.')}
      <button type="button" className="difm-button" disabled={busy}
        onClick={() => void change({ action: 'restore', id: trashed })}>{t('Undo')}</button>
    </div>}
    {charts ? <SavedGrid ui={ui} charts={charts} active={active} busy={busy} change={change} />
      : !notice && <p role="status">{t('Loading saved charts…')}</p>}
  </div>;
}
