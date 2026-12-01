import { useEffect, useRef, useState } from 'react';
import type { LibraryItem } from '@difm/library';
import type { SheetDocument } from '@difm/sheets';
import { mountSheetGrid } from '@difm/sheets/univer';
import type { SheetsBridge } from '../../../contracts/sheets.ts';
import { libraryError, useLibraryAction } from '../library/library-state.ts';
import './sheets.css';

type EditorInput = { item: LibraryItem; sheets: SheetsBridge };

function useSheetDocument({ item, sheets }: EditorInput) {
  const [result, setResult] = useState<{ data?: SheetDocument; error?: string }>({});
  useEffect(() => {
    let mounted = true;
    void sheets.request({ type: 'open', id: item.id })
      .then((data) => { if (mounted) setResult({ data }); })
      .catch((error: unknown) => { if (mounted) setResult({ error: libraryError({ error }) }); });
    return () => { mounted = false; };
  }, [item.id, sheets]);
  return result;
}

function SheetGrid({ item, sheets, data }: EditorInput & { data: SheetDocument }) {
  const container = useRef<HTMLDivElement>(null);
  const grid = useRef<ReturnType<typeof mountSheetGrid> | undefined>(undefined);
  const [sheet, setSheet] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [ready, setReady] = useState(false);
  const action = useLibraryAction();
  useEffect(() => {
    if (!container.current) return;
    try {
      grid.current = mountSheetGrid({ container: container.current, name: item.name, document: data });
      setReady(true);
    } catch (error) {
      setLoadError(libraryError({ error }));
    }
    return () => { grid.current?.dispose({}); grid.current = undefined; };
  }, [data, item.name]);
  const save = () => action.run({ work: async () => {
    const edits = await grid.current?.edits({});
    if (!edits) return;
    const copy = await sheets.request({ type: 'save', id: item.id, edits });
    return `Saved “${copy.name}” to Library → Documents.`;
  } });
  const choose = ({ index }: { index: number }) => {
    grid.current?.choose({ index });
    setSheet(index);
  };
  return <section className="difm-sheet-editor" aria-label="Spreadsheet editor">
    <div className="difm-library-controls">
      {data.worksheets.length > 1 && <label>Worksheet <select value={sheet} disabled={!ready}
        onChange={(event) => choose({ index: Number(event.target.value) })}>
        {data.worksheets.map(({ name }, index) => <option key={name} value={index}>{name}</option>)}
      </select></label>}
      <button type="button" className="difm-button is-primary" disabled={!ready || action.busy} onClick={() => void save()}>
        {action.busy ? 'Saving…' : 'Save as copy'}
      </button>
    </div>
    {loadError ? <p role="alert">{loadError}</p> : <div ref={container} className="difm-sheet-grid" />}
    <p className="difm-sheet-hint">{data.format === 'csv' ? 'CSV copies store cell values.' : 'Edit cell values and formulas. Excel recalculates formulas when you open an edited copy.'}</p>
    {action.status && <p role="status">{action.status}</p>}
    {action.error && <p role="alert">{action.error}</p>}
  </section>;
}

export default function SheetEditor(input: EditorInput) {
  const { data, error } = useSheetDocument(input);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Opening spreadsheet…</p>;
  return <SheetGrid {...input} data={data} />;
}
