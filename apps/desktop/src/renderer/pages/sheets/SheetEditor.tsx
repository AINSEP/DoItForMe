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

function useSheetGrid({ item, data }: Pick<EditorInput, 'item'> & { data: SheetDocument }) {
  const host = useRef<HTMLDivElement>(null);
  const grid = useRef<ReturnType<typeof mountSheetGrid> | undefined>(undefined);
  const [loadError, setLoadError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const target = host.current;
    if (!target) return;
    const surface = target.ownerDocument.createElement('div');
    surface.style.height = '100%';
    target.append(surface);
    let mounted = true;
    let instance: ReturnType<typeof mountSheetGrid> | undefined;
    queueMicrotask(() => {
      if (!mounted) return;
      try {
        instance = mountSheetGrid({ container: surface, name: item.name, document: data });
        grid.current = instance;
        setLoadError('');
        setReady(true);
      } catch (error) {
        setLoadError(libraryError({ error }));
      }
    });
    return () => {
      mounted = false;
      setReady(false);
      if (grid.current === instance) grid.current = undefined;
      // Univer owns a React root inside this surface. Release it after the parent commit.
      queueMicrotask(() => { instance?.dispose({}); surface.remove(); });
    };
  }, [data, item.name]);
  return { container: host, grid, loadError, ready };
}

function SheetGrid({ item, sheets, data }: EditorInput & { data: SheetDocument }) {
  const { container, grid, loadError, ready } = useSheetGrid({ item, data });
  const [sheet, setSheet] = useState(0);
  const action = useLibraryAction();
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
