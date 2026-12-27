import { operationError } from '@difm/contracts';
import { viewFailureCopy } from '../../core/errors.ts';
import { useState, type FormEvent } from 'react';
import type { SheetsBridge } from '@difm/contracts';
import type { ChartLibrary, ChartSources, PlaygroundUi } from './ports.ts';
import { chartFromForm, type Chart, type DataSource } from './data.ts';

const formats = [
  { id: 'bar', label: 'Bar' }, { id: 'line', label: 'Line' }, { id: 'area', label: 'Area' },
  { id: 'pie', label: 'Pie' }, { id: 'donut', label: 'Donut' },
] as const;
const sources = [
  { id: 'paste', label: 'Pasted data' }, { id: 'sheet', label: 'Sheet range' },
  { id: 'collection', label: 'Collection' }, { id: 'chat', label: 'Chat' },
] as const;

export function chartStyleName(style: Chart['style']) {
  return formats.find(({ id }) => id === style)!.label;
}

function WorksheetChoice({ ui, sheets, id }: { ui: PlaygroundUi; sheets: SheetsBridge; id: string }) {
  const { t } = ui;
  const { names, error, retry } = ui.useWorksheetNames(sheets, id);
  if (error) return <><p role="alert">{t('Could not open the spreadsheet.')}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></>;
  if (!names) return <p role="status">{t('Loading worksheets…')}</p>;
  return <label>{t('Worksheet')}<select name="worksheet" required>
    {names.map((name) => <option key={name}>{name}</option>)}
  </select></label>;
}

function SheetChoice({ ui, library, sheets }: { ui: PlaygroundUi; library: ChartLibrary; sheets: SheetsBridge }) {
  const { t } = ui;
  const [file, setFile] = useState('');
  const { files, query, search, error } = ui.useSheetFiles(library);
  return <>
    <label>{t('Find a spreadsheet')}<input type="search" value={query}
      onChange={(event) => { setFile(''); search(event.currentTarget.value); }} maxLength={240} /></label>
    <label>{t('Spreadsheet')}<select name="file" required value={file} onChange={(event) => setFile(event.currentTarget.value)}>
      <option value="">{t('Select a spreadsheet')}</option>
      {files?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    {error && <p role="alert">{t('Could not list Library spreadsheets.')}</p>}
    {files?.length === 0 && <p role="status">{t('No matching spreadsheets in Library.')}</p>}
    {file && <WorksheetChoice ui={ui} key={file} sheets={sheets} id={file} />}
    <RangeInput ui={ui} />
  </>;
}

function RangeInput({ ui }: { ui: PlaygroundUi }) {
  const { t } = ui;
  return <label>{t('Cell range')}<input name="range" placeholder={t('A1:B20')} maxLength={25} required /></label>;
}

function DataFields({ ui, source, bridge }: { ui: PlaygroundUi; source: DataSource; bridge: ChartSources }) {
  const { t } = ui;
  if (source === 'paste') return <label>{t('CSV or tab-separated data')}
    <textarea name="paste" rows={8} maxLength={50_000} placeholder={t('Category,Value\nBooks,45\nTravel,30')} required />
    <small>{t('Use one label column and one or two numeric columns.')}</small>
  </label>;
  if (source === 'sheet' && bridge.sheets) return <SheetChoice ui={ui} library={bridge.library} sheets={bridge.sheets} />;
  if (source === 'collection') return <>
    <label>{t('Library tag')}<input name="collection" maxLength={48} required /></label>
    <RangeInput ui={ui} />
    <p className="difm-playground-hint">{t('Use the same range on the first worksheet of each spreadsheet with this tag. Matching headers are included once.')}</p>
  </>;
  return <p role="status">{t('Spreadsheets are unavailable.')}</p>;
}

function NewChartFields({ ui, bridge, source, select, locked, clear, preview }: { ui: PlaygroundUi;
  bridge: ChartSources; source: DataSource | 'chat'; select: (source: DataSource | 'chat') => void;
  locked: boolean; clear: () => void; preview: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { t } = ui;
  return <form className="difm-card difm-playground-form" onSubmit={preview} onChange={clear}>
    <fieldset disabled={locked}>
      <label>{t('Data source')}<select value={source} onChange={(event) => select(event.currentTarget.value as DataSource | 'chat')}>
        {sources.map(({ id, label }) => <option value={id} key={id}>{t(label)}</option>)}
      </select></label>
      {source === 'chat' ? <ChatSource ui={ui} /> : <>
        <div className="difm-playground-fields">
          <label>{t('Chart title')}<input name="title" maxLength={120} required /></label>
          <label>{t('Chart type')}<select name="style">{formats.map(({ id, label }) => <option key={id} value={id}>{t(label)}</option>)}</select></label>
        </div>
        <DataFields ui={ui} key={source} source={source} bridge={bridge} />
        <label className="difm-playground-check"><input name="headers" type="checkbox" defaultChecked />{t('First row contains headers')}</label>
        <button className="difm-button is-primary" type="submit">{t('Preview chart')}</button>
      </>}
    </fieldset>
  </form>;
}

function ChatSource({ ui }: { ui: PlaygroundUi }) {
  const { t, Glyph } = ui;
  return <>
    <p>{t('Ask the assistant to chart your data. It can put the chart on the canvas for you, or use Add to canvas under the chart.')}</p>
    <a className="difm-button is-primary" href="#/chat"><Glyph name="chat-3-line" />{t('Go to chat')}</a>
  </>;
}

export function useChartEditor(bridge: ChartSources, add: (chart: Chart) => Promise<unknown>, onAdded: () => void) {
  const [source, select] = useState<DataSource | 'chat'>('paste');
  const [chart, setChart] = useState<Chart>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (source === 'chat' || busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try { setChart(await chartFromForm(source, data, bridge)); }
    catch (error) { setError(operationError({ error, fallback: viewFailureCopy.chartPreview })); }
    finally { setBusy(false); }
  }
  async function addChart() {
    if (!chart || busy) return;
    setBusy(true);
    setError('');
    try { await add(chart); setChart(undefined); onAdded(); }
    catch (error) { setError(operationError({ error, fallback: viewFailureCopy.chartSave })); }
    finally { setBusy(false); }
  }
  return { source, select, chart, error, busy, preview, add: addChart,
    clear: () => { setChart(undefined); setError(''); } };
}

export function NewChart({ ui, bridge, add, onAdded }: {
  ui: PlaygroundUi; bridge: ChartSources; add: (chart: Chart) => Promise<unknown>; onAdded: () => void;
}) {
  const { t, NumericChart, Glyph } = ui;
  const { chart, error, busy, add: addChart, ...fields } = ui.useChartEditor(bridge, add, onAdded);
  return <div className="difm-playground-new">
    <NewChartFields ui={ui} {...fields} bridge={bridge} locked={busy} />
    {error && <p className="difm-playground-error" role="alert">{t(error)}</p>}
    {chart && <section className="difm-card difm-playground-preview">
      <NumericChart {...chart} />
      <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => void addChart()}>
        <Glyph name="add-box-line" />{t('Add to canvas')}
      </button>
    </section>}
  </div>;
}
