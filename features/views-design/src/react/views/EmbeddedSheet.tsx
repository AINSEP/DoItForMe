import type { EditorControls, EditorUi, GridSelection as Selection, MountWorkbookGrid, WorkbookGrid as Grid, WorkbookProps } from './editor-ports.ts';
import { describeError } from '../../core/errors.ts';

import { a1Range, chartInput, type EditorAddress } from '@difm/contracts';
import { useEffect, useRef, useState } from 'react';
import { MenuAction, ToolMenu } from '@jini-ai/canvas/document-editor';
import '@jini-ai/canvas/document-editor/style.css';
import type { SheetDocument, Worksheet } from '@difm/sheets';
import type { EditorSnapshot, SheetChart } from '@difm/contracts';
import { SheetNotices, useSheetLimit, type SheetLimit } from './sheet-limit.tsx';

type Snapshot = Extract<EditorSnapshot, { kind: 'Spreadsheet' }>;

function chartData(tab: Worksheet | undefined, range: string) {
  if (!tab) return [];
  const entries = range.replaceAll('$', '').toUpperCase().split(':').map((entry) => /^([A-Z]+)(\d+)$/u.exec(entry));
  const start = entries[0];
  const end = entries[1];
  if (!start || !end) return [];
  const left = [...start[1]!].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  const values = new Map(tab.cells.filter(({ column }) => column === left + 1).map(({ row, value }) => [row, value]));
  const names = new Map(tab.cells.filter(({ column }) => column === left).map(({ row, value }) => [row, value]));
  return Array.from({ length: Number(end[2]) - Number(start[2]) + 1 }, (_, index) => {
    const row = Number(start[2]) + index - 1;
    const name = String(names.get(row) ?? `Row ${row + 1}`).slice(0, 120);
    const value = chartValue(values.get(row));
    return value === undefined ? [] : [{ name, value }];
  }).flat();
}

function chartValue(value: unknown) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(value.trim())) return;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function ChartFigure({ chart, worksheet, ui }: { chart: SheetChart; worksheet?: Worksheet; ui: EditorUi }) {
  const { t, NumericChart } = ui;
  const rows = chartData(worksheet, chart.range);
  const style = chartInput.shape.style.safeParse(chart.style);
  return <figure className="difm-embedded-chart"><figcaption>{chart.title} <small>{worksheet?.name} · {chart.range}</small></figcaption>
    {rows.length && style.success ? <NumericChart rows={rows} style={style.data} /> : <p>{t('Enter numeric values in the second chart column.')}</p>}
  </figure>;
}

function useNativeSave(editor: EditorControls, grid: React.RefObject<Grid | undefined>, limit: SheetLimit) {
  const timer = useRef<number | undefined>(undefined);
  const captured = useRef<string | undefined>(undefined);
  const latest = useRef(editor);
  latest.current = editor;
  const save = () => {
    timer.current = undefined;
    const active = grid.current;
    if (!active || latest.current.incoming || active.editing()) return;
    if (latest.current.busy) {
      timer.current = window.setTimeout(save, 150);
      return;
    }
    const value = active.capture();
    if (limit.refuse(value)) return;
    captured.current = value;
    void latest.current.patch({ op: 'sheet.capture', grid: value });
  };
  const edited = () => {
    latest.current.markDirty(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, 400);
  };
  const latestSave = useRef(save);
  latestSave.current = save;
  // Leaving within the save delay would drop the last cell, so save it now.
  useEffect(() => () => {
    if (timer.current === undefined) return;
    window.clearTimeout(timer.current);
    latestSave.current();
  }, []);
  return { captured, edited, save };
}

function useMountInput(workbook: SheetDocument, captured: React.RefObject<string | undefined>) {
  const previous = useRef(workbook);
  const input = useRef(workbook);
  if (previous.current !== workbook) {
    if (!workbook.grid || workbook.grid !== captured.current) {
      if (JSON.stringify(previous.current) !== JSON.stringify(workbook)) input.current = workbook;
    } else if (previous.current.grid === workbook.grid && JSON.stringify(previous.current.worksheets) !== JSON.stringify(workbook.worksheets)) {
      input.current = workbook;
    }
    previous.current = workbook;
  }
  return input.current;
}

function useNativeGrid(snapshot: Snapshot, editor: EditorControls, selection: (range: Selection) => void, mountGrid: MountWorkbookGrid, key: string) {
  const host = useRef<HTMLDivElement>(null);
  const grid = useRef<Grid | undefined>(undefined);
  const limit = useSheetLimit(key, snapshot.revision);
  const local = useNativeSave(editor, grid, limit);
  const initial = useMountInput(snapshot.workbook, local.captured);
  const shown = useRef(initial);
  const limits = useRef(limit);
  limits.current = limit;
  const opened = useRef(() => {});
  opened.current = () => { if (grid.current && limit.mounted(grid.current)) editor.markDirty(true); };
  const change = useRef(local.edited);
  change.current = local.edited;
  const retained = useRef<Selection>(undefined);
  const appliedReveal = useRef<Snapshot['reveal']>(undefined);
  const reveal = useRef(snapshot.reveal);
  reveal.current = snapshot.reveal;
  const selected = useRef(selection);
  selected.current = (range) => {
    retained.current = { sheet: range.sheet, range: a1Range.safeParse(range.range).data };
    selection(range);
  };
  const [ready, setReady] = useState(false);
  const [error, report] = useState('');
  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    // A different workbook was loaded over the one on screen, by choice: its unsaved changes go.
    if (shown.current !== initial) limits.current.discard();
    shown.current = initial;
    return attachGrid({ parent, grid, snapshot: initial, title: snapshot.title, change, selected, retained, reveal: reveal.current, appliedReveal, setReady, report, mountGrid, restore: limits.current.restore, opened });
  }, [initial, snapshot.title, mountGrid]);
  return { host, grid, ready, error, save: local.save, limit };
}

function attachGrid({ parent, grid, snapshot, title, change, selected, retained, reveal, appliedReveal, setReady, report, mountGrid, restore, opened }: {
  restore: () => string | undefined; opened: React.RefObject<() => void>;
  mountGrid: MountWorkbookGrid; parent: HTMLElement; grid: React.RefObject<Grid | undefined>; snapshot: SheetDocument; title: string;
  selected: React.RefObject<(range: Selection) => void>; retained: React.RefObject<Selection | undefined>;
  reveal?: Snapshot['reveal']; appliedReveal: React.RefObject<Snapshot['reveal']>;
  change: React.RefObject<() => void>; setReady: (value: boolean) => void; report: (message: string) => void;
}) {
  const surface = document.createElement('div');
  surface.className = 'difm-univer-surface';
  parent.append(surface);
  const isDark = () => document.documentElement.dataset['theme'] === 'dark';
  let active: Grid | undefined;
  let attempted = false;
  const mount = () => {
    if (attempted || !parent.clientWidth || !parent.clientHeight) return;
    attempted = true;
    try {
      const changed = () => change.current();
      const requested = reveal !== appliedReveal.current ? reveal : undefined;
      active = mountGrid({ name: title, container: surface, document: snapshot, locale: document.documentElement.lang, full: true, dark: isDark(), initialSelection: requested ?? retained.current, restore: restore(), onChange: changed, onEditing: changed, onSelection: (range) => selected.current(range) });
      grid.current = active;
      appliedReveal.current = reveal;
      const actual = requested && active.selection();
      if (actual) selected.current(actual);
      opened.current();
      setReady(true);
      report('');
    } catch (problem) { report(describeError(problem, 'Could not initialize Univer.')); }
  };
  const resize = new ResizeObserver(mount);
  resize.observe(parent);
  const appearance = new MutationObserver(() => {
    active?.setDark(isDark());
    active?.setLocale(document.documentElement.lang);
  });
  appearance.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-jini-theme', 'lang'] });
  setReady(false);
  return () => {
    resize.disconnect();
    appearance.disconnect();
    if (grid.current === active) grid.current = undefined;
    queueMicrotask(() => { active?.dispose({}); surface.remove(); });
  };
}

type ActionProps = { ui: EditorUi; editor: EditorControls; grid: React.RefObject<Grid | undefined>; ready: boolean; limit: SheetLimit; title: string };

/** With changes that cannot be saved, the tab is written from the screen and XLSX from the last save. */
function UnsavedExports({ ui, editor, grid, title }: ActionProps) {
  const { t } = ui;
  const screenCsv = () => {
    const file = grid.current?.csv();
    if (file) ui.download({ name: `${title} - ${file.sheet}.csv`, mime: 'text/csv', bytes: file.bytes });
  };
  return <>
    <MenuAction name={t('Export active tab as CSV')} run={screenCsv} />
    {!editor.busy && !editor.incoming && <MenuAction name={t('Export last saved XLSX')} run={() => void editor.exportFile('xlsx')} />}
  </>;
}

function ExportChoices(props: ActionProps) {
  const { ui: { t }, editor, grid, ready, limit } = props;
  if (ready && editor.dirty && (limit.tooLarge === 'unsaved' || limit.tooLarge === 'stale')) return <UnsavedExports {...props} />;
  if (!ready || editor.busy || editor.dirty || editor.incoming) return <span>{t('Wait for the workbook to finish saving.')}</span>;
  return <>
    <MenuAction name={t('Export XLSX')} run={() => void editor.exportFile('xlsx')} />
    <MenuAction name={t('Export active tab as CSV')} run={() => void editor.exportFile('csv', grid.current?.activeSheet())} />
  </>;
}

function SheetActions({ fullScreen, ...props }: ActionProps & { fullScreen?: boolean }) {
  const { t, IconButton, Glyph, FileTools, ask } = props.ui;
  const actions = <div className="difm-sheet-actions" aria-label={t('Workbook actions')}>
    <IconButton label={t('AI fill')} icon="sparkling-2-line" onClick={ask} />
    <ToolMenu label={t('Export workbook')} icon={<Glyph name="download-2-line" size={16} />}>
      <ExportChoices {...props} />
    </ToolMenu>
  </div>;
  return fullScreen ? <FileTools>{actions}</FileTools> : actions;
}

function SheetPreview({ snapshot, ui }: { snapshot: Snapshot; ui: EditorUi }) {
  const { worksheets } = snapshot.workbook;
  const tab = worksheets[0];
  return <div className="difm-sheet-preview">
    {tab && <PreviewCells t={ui.t} tab={tab} />}
    <SheetCharts ui={ui} snapshot={snapshot} />
  </div>;
}

function PreviewCells({ tab, t }: { tab: Worksheet; t: EditorUi['t'] }) {
  const columns = Math.min(tab.columns, 8);
  const rows = Math.min(tab.rows, 8);
  if (!columns || !rows) return <p>{tab.name} {t('is empty.')}</p>;
  const preview = new Map(tab.cells.filter(({ row, column }) => row < rows && column < columns)
    .map(({ row, column, value, formula }) => [row * 8 + column, value ?? formula ?? '']));
  return <table aria-label={tab.name}><thead><tr>{Array.from({ length: columns }, (_, i) =>
    <th key={i} scope="col">{String.fromCharCode(65 + i)}</th>)}</tr></thead>
    <tbody>{Array.from({ length: rows }, (_, row) => <tr key={row}>
      {Array.from({ length: columns }, (_, column) => <td key={column}>{String(preview.get(row * 8 + column) ?? '')}</td>)}
    </tr>)}</tbody>
  </table>;
}

function SheetCharts({ snapshot, ui }: { snapshot: Snapshot; ui: EditorUi }) {
  if (!snapshot.charts.length) return null;
  return <div className="difm-sheet-charts">
    {snapshot.charts.map((chart, i) => <ChartFigure ui={ui} key={i} chart={chart} worksheet={snapshot.workbook.worksheets.find(({ name }) => name === chart.sheet)} />)}
  </div>;
}

export function EmbeddedWorkbook({ snapshot, editor, readOnly, address, fullScreen, ui, mountGrid }: WorkbookProps & { mountGrid: MountWorkbookGrid }) {
  return readOnly ? <SheetPreview ui={ui} snapshot={snapshot} /> : <EditableWorkbook ui={ui} mountGrid={mountGrid} useGrid={useNativeGrid} snapshot={snapshot} editor={editor} address={address} fullScreen={fullScreen} />;
}

function EditableWorkbook({ snapshot, editor, address, fullScreen, ui, useGrid, mountGrid }: { fullScreen?: boolean; mountGrid: MountWorkbookGrid; ui: EditorUi; useGrid: typeof useNativeGrid; snapshot: Snapshot; editor: EditorControls; address: EditorAddress }) {
  const { t } = ui;
  const select = (range: { sheet: string; range?: string }) => ui.selectObject({ ...address, kind: 'sheet', title: snapshot.title, sheet: range.sheet, range: a1Range.safeParse(range.range).data });
  const { host, grid, ready, error, save, limit } = useGrid(snapshot, editor, select, mountGrid, `${address.id}/${address.node ?? ''}`);
  const activate = () => {
    const current = grid.current?.selection();
    if (current) select(current);
  };
  return <div className="difm-native-workbook">
    <SheetActions ui={ui} editor={editor} grid={grid} ready={ready} limit={limit} title={snapshot.title} fullScreen={fullScreen} />
    {error && <p className="difm-sheet-message" role="alert">{error}</p>}
    {!ready && !error && <p className="difm-sheet-message" role="status">{t('Opening workbook…')}</p>}
    <SheetNotices t={t} limit={limit} />
    <div className="difm-sheet-grid difm-native-grid" ref={host} onPointerDownCapture={activate} onFocusCapture={activate} aria-label={t('Univer workbook')} />
    {editor.dirty && !editor.busy && editor.error && !limit.tooLarge && <button type="button" className="difm-button" onClick={save}>{t('Retry saving workbook')}</button>}
    <SheetCharts ui={ui} snapshot={snapshot} />
  </div>;
}
