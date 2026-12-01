import { useEffect, useRef, useState } from 'react';
import type { Worksheet } from '@difm/sheets';
import { chartInput, sheetName, type EditorSnapshot, type SheetChart } from '../../contracts/embedded-editors.ts';
import { NumericChart } from '../components/ChatCharts.tsx';
import { useSheetGrid } from '../pages/sheets/SheetEditor.tsx';
import type { EditorControls } from './EmbeddedEditor.tsx';
import { PageDialog } from './PageDialog.tsx';

type Snapshot = Extract<EditorSnapshot, { kind: 'Spreadsheet' }>;
type Form = 'worksheet' | 'chart';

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

function ChartFigure({ chart, worksheet }: { chart: SheetChart; worksheet?: Worksheet }) {
  const rows = chartData(worksheet, chart.range);
  return <figure className="difm-embedded-chart"><figcaption>{chart.title} <small>{worksheet?.name} · {chart.range}</small></figcaption>
    {rows.length ? <NumericChart rows={rows} style={chart.style} /> : <p>Enter numeric values in the second chart column.</p>}
  </figure>;
}

function SheetDialog({ form, editor, sheet, close }: { form: Form; editor: EditorControls; sheet: string; close: () => void }) {
  const [error, report] = useState('');
  const chart = form === 'chart';
  return <PageDialog title={chart ? 'Add chart' : 'Add worksheet'} close={close}>
    <form className="difm-block-settings" onSubmit={(event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      try {
        if (chart) void editor.patch({ op: 'sheet.add_chart', ...chartInput.parse({ ...fields, sheet }) });
        else void editor.patch({ op: 'sheet.add_sheet', name: sheetName.parse(fields['name']) });
        close();
      } catch (problem) { report(problem instanceof Error ? 'Enter a valid name or two-column A1 range.' : 'Check the fields.'); }
    }}>
      {chart ? <>
        <label>Title <input name="title" maxLength={120} required /></label>
        <label>Data range <input name="range" placeholder="A1:B5" maxLength={25} required /></label>
        <label>Chart style <select name="style"><option value="bar">Bar</option><option value="line">Line</option>
          <option value="area">Area</option><option value="pie">Pie</option></select></label>
      </> : <label>Worksheet name <input name="name" maxLength={31} required /></label>}
      {error && <p role="alert">{error}</p>}
      <div className="difm-view-controls">
        <button type="submit" className="difm-button">Add {chart ? 'chart' : 'worksheet'}</button>
        <button type="button" className="difm-button" onClick={close}>Cancel</button>
      </div>
    </form>
  </PageDialog>;
}

export function EmbeddedSheet({ snapshot, editor, readOnly }: { snapshot: Snapshot; editor: EditorControls; readOnly: boolean }) {
  const [selected, select] = useState(0);
  const [form, setForm] = useState<Form>();
  const focused = useRef(false);
  const { container, grid, loadError, ready } = useSheetGrid({ name: snapshot.title, data: snapshot.workbook,
    onChange: () => { if (!readOnly && focused.current) editor.markDirty(true); } });
  const { worksheets } = snapshot.workbook;
  const index = Math.min(selected, worksheets.length - 1);
  const sheet = worksheets[index]!.name;
  const blocked = !ready || editor.busy || Boolean(editor.incoming);
  useEffect(() => { if (ready) grid.current?.choose({ index }); }, [grid, index, ready, snapshot.workbook]);
  const save = () => void editor.patch(async () => {
    const edits = await grid.current?.edits({});
    if (!edits) throw new Error('Wait for the spreadsheet to open.');
    return { op: 'sheet.edit', edits };
  });
  return <>
    <div className="difm-view-controls" aria-label="Spreadsheet controls">
      <label>Worksheet <select value={index} onChange={(event) => select(Number(event.currentTarget.value))}>
        {worksheets.map(({ name }, offset) => <option key={name} value={offset}>{name}</option>)}
      </select></label>
      {!readOnly && <SheetActions editor={editor} blocked={blocked} sheet={sheet} save={save} open={setForm} />}
    </div>
    {loadError && <p role="alert">{loadError}</p>}
    <div inert={readOnly || editor.busy} className="difm-sheet-grid" ref={container}
      onFocusCapture={() => { focused.current = true; }} onPointerDownCapture={() => { focused.current = true; }} />
    {snapshot.charts.map((chart, i) => <ChartFigure key={i} chart={chart} worksheet={worksheets.find(({ name }) => name === chart.sheet)} />)}
    {form && <SheetDialog form={form} editor={editor} sheet={sheet} close={() => setForm(undefined)} />}
  </>;
}

function SheetActions({ editor, blocked, sheet, save, open }: {
  editor: EditorControls; blocked: boolean; sheet: string; save: () => void; open: (form: Form) => void;
}) {
  const locked = blocked || editor.dirty;
  return <>
    <button type="button" disabled={blocked} onClick={save}>Save cells</button>
    <button type="button" disabled={locked} onClick={() => open('worksheet')}>Add worksheet</button>
    <button type="button" disabled={locked} onClick={() => open('chart')}>Add chart</button>
    <button type="button" disabled={locked} onClick={() => void editor.patch({ op: 'sheet.recalc' })}>Recalculate</button>
    <button type="button" disabled={locked} onClick={() => void editor.exportFile('csv', sheet)}>Export CSV</button>
    <button type="button" disabled={locked} onClick={() => void editor.exportFile('xlsx')}>Export XLSX</button>
  </>;
}
