import { useCallback, useState } from 'react';
import type { LibraryItem } from '@difm/library';
import type { SheetFormat } from '@difm/sheets';
import type { SheetsBridge } from '../../../contracts/sheets.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { LibraryItemDialog } from '../library/LibraryItemDialog.tsx';
import { formatSize, importMessage, useLibraryAction, useLibraryQuery, type LibrarySurface } from '../library/library-state.ts';
import '../library/library.css';
import './sheets.css';

type SheetsPageProps = LibrarySurface & { sheets: SheetsBridge };

function SheetFiles({ items, select }: { items: LibraryItem[]; select: (input: { item: LibraryItem }) => void }) {
  if (!items.length) return <EmptyState title="No spreadsheets found" hint="Import a CSV or XLSX file or choose another format." />;
  return <ul className="difm-sheet-files">
    {items.map((item) => <li key={item.id}>
      <button className="difm-library-document" onClick={() => select({ item })}>{item.name}</button>
      <small>{formatSize(item)}</small>
    </li>)}
  </ul>;
}

function useSheetFiles({ library, sheets }: Pick<SheetsPageProps, 'library' | 'sheets'>) {
  const [format, setFormat] = useState<SheetFormat>('csv');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const read = useCallback(() => sheets.request({ type: 'list', format, query, offset }), [format, query, offset, sheets]);
  const page = useLibraryQuery({ bridge: library, read });
  const changeFormat = ({ value }: { value: string }) => { setFormat(value === 'xlsx' ? 'xlsx' : 'csv'); setOffset(0); };
  const changeQuery = ({ value }: { value: string }) => { setQuery(value); setOffset(0); };
  return { page, format, query, offset, changeFormat, changeQuery, move: ({ by }: { by: number }) => setOffset(offset + by * 24) };
}

function SheetResults({ state, select }: { state: ReturnType<typeof useSheetFiles>; select: (input: { item: LibraryItem }) => void }) {
  const { page, offset, move } = state;
  if (page?.error) return <p role="alert">{page.error}</p>;
  if (!page?.data) return <p role="status">Loading spreadsheets…</p>;
  const { items, more } = page.data;
  return <>
    <SheetFiles items={items} select={select} />
    {(offset > 0 || more) && <nav className="difm-library-controls" aria-label="Spreadsheet pages">
      <button className="difm-button" disabled={!offset} onClick={() => move({ by: -1 })}>Previous</button>
      <button className="difm-button" disabled={!more} onClick={() => move({ by: 1 })}>Next</button>
    </nav>}
  </>;
}

export default function SheetsPage({ library, pdf, sheets }: SheetsPageProps) {
  const state = useSheetFiles({ library, sheets });
  const [selected, setSelected] = useState<LibraryItem>();
  const action = useLibraryAction();
  const pick = () => action.run({ work: async () => importMessage(await library.request({ type: 'pick' })) });
  const active = state.page?.data?.items.find(({ id }) => selected?.id === id) ?? selected;
  return <div className="difm-library-page">
    <PageHeading title="Sheets" actions={<button className="difm-button is-primary" disabled={action.busy}
      onClick={() => void pick()}>Import files</button>} />
    <div className="difm-library-controls difm-library-filters">
      <label>Format <select value={state.format} onChange={(event) => state.changeFormat({ value: event.target.value })}>
        <option value="csv">CSV</option><option value="xlsx">Excel (.xlsx)</option>
      </select></label>
      <input type="search" aria-label="Search spreadsheets" placeholder="Search names and tags" value={state.query} maxLength={240}
        onChange={(event) => state.changeQuery({ value: event.target.value })} />
    </div>
    {action.status && <p role="status">{action.status}</p>}
    {action.error && <p role="alert">{action.error}</p>}
    <SheetResults state={state} select={({ item }) => setSelected(item)} />
    {active && <LibraryItemDialog key={active.id} item={active} library={library} pdf={pdf} sheets={sheets}
      onClose={() => setSelected(undefined)} />}
  </div>;
}
