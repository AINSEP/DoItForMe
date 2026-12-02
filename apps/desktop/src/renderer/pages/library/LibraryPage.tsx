import { officeFileKind, officeHref } from '../../../contracts/office.ts';
import { readBridge } from '../../bridge.ts';
import { useCallback, useState } from 'react';
import type { DragEvent } from 'react';
import type { LibraryItem, LibraryKind } from '@difm/library';
import type { LibraryBridge } from '../../../contracts/library.ts';
import type { SheetsBridge } from '../../../contracts/sheets.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { LibraryItemDialog } from './LibraryItemDialog.tsx';
import { MediaThumbnail } from './MediaPreview.tsx';
import { formatSize, importMessage, useLibraryAction, useLibraryQuery, type LibrarySurface } from './library-state.ts';
import './library.css';

const pageSize = 24;
const mediaKinds: readonly LibraryKind[] = ['image', 'video'];
const fileKinds: readonly LibraryKind[] = ['document', 'other', 'image', 'video'];

type ItemList = { items: LibraryItem[]; onOpen: (id: string) => void };

function MediaGrid({ items, onOpen, library }: ItemList & { library: LibraryBridge }) {
  return <ul className="difm-library-grid">
    {items.map((item) => <li key={item.id}>
      <button type="button" className="difm-library-tile" onClick={() => onOpen(item.id)}>
        <MediaThumbnail item={item} library={library} />
        <span className="difm-library-filename">{item.name}</span>
        <small>{item.tags.length ? item.tags.join(' · ') : formatSize(item)}</small>
      </button>
    </li>)}
  </ul>;
}

function DocumentList({ items, onOpen }: ItemList) {
  return <table className="difm-library-table">
    <thead><tr><th scope="col">Name</th><th scope="col">Tags</th><th scope="col">Size</th></tr></thead>
    <tbody>{items.map((item) => <tr key={item.id}>
      <td><button className="difm-library-document" onClick={() => onOpen(item.id)}>{item.name}</button>
        {officeFileKind(item) && <button type="button" className="difm-button difm-library-details" aria-label={`File details for ${item.name}`}
          onClick={() => onOpen(`details:${item.id}`)}>Details</button>}</td>
      <td>{item.tags.join(' · ')}</td><td>{formatSize(item)}</td>
    </tr>)}</tbody>
  </table>;
}

function useFilters({ library, media }: { library: LibraryBridge; media: boolean }) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [offset, setOffset] = useState(0);
  const read = useCallback(() => library.request({ type: 'list',
    filter: { query, tag, kinds: media ? mediaKinds : fileKinds, limit: pageSize, offset },
  }), [library, media, query, tag, offset]);
  const result = useLibraryQuery({ bridge: library, read });
  const change = ({ field, value }: { field: 'query' | 'tag'; value: string }) => {
    setOffset(0);
    (field === 'tag' ? setTag : setQuery)(value);
  };
  return { query, tag, offset, change, result, move: ({ by }: { by: number }) => setOffset(offset + by * pageSize) };
}

function LibraryFilters({ state }: { state: ReturnType<typeof useFilters> }) {
  return <div className="difm-library-controls difm-library-filters">
    <input type="search" aria-label="Search library" placeholder="Search names and tags" value={state.query} maxLength={240}
      onChange={(event) => state.change({ field: 'query', value: event.target.value })} />
    <input type="search" aria-label="Filter by tag" placeholder="Filter by tag" value={state.tag} maxLength={48}
      onChange={(event) => state.change({ field: 'tag', value: event.target.value })} />
  </div>;
}

function LibraryResults({ state, media, library, onOpen }: {
  state: ReturnType<typeof useFilters>; media: boolean; library: LibraryBridge; onOpen: (id: string) => void;
}) {
  if (state.result?.error) return <p role="alert">{state.result.error}</p>;
  const page = state.result?.data;
  if (!page) return <p role="status">Loading files…</p>;
  const items = { items: page.items, onOpen };
  return <>
    {page.items.length === 0 ? <EmptyState title="No files found" hint="Import a file or clear your filters." />
      : media ? <MediaGrid {...items} library={library} /> : <DocumentList {...items} />}
    {(state.offset > 0 || page.more) && <nav className="difm-library-controls" aria-label="Library pages">
      <button className="difm-button" disabled={state.offset === 0} onClick={() => state.move({ by: -1 })}>Previous</button>
      <button className="difm-button" disabled={!page.more} onClick={() => state.move({ by: 1 })}>Next</button>
    </nav>}
  </>;
}

function dropFiles({ event, busy, library, run }: {
  event: DragEvent; busy: boolean; library: LibraryBridge; run: ReturnType<typeof useLibraryAction>['run'];
}) {
  event.preventDefault();
  if (busy) return;
  const files = Array.from(event.dataTransfer.files);
  if (files.length) void run({ work: async () => importMessage(await library.drop({ files })) });
}

function selectedItem(current: { error?: string; data?: LibraryItem } | undefined, match: LibraryItem | undefined, selected: LibraryItem | undefined) {
  return current?.error ? undefined : current?.data ?? match ?? selected;
}

function useLibrarySelection(library: LibraryBridge, state: ReturnType<typeof useFilters>, action: ReturnType<typeof useLibraryAction>) {
  const [selected, setSelected] = useState<LibraryItem>();
  const find = ({ id }: { id?: string }) => state.result?.data?.items.find((item) => item.id === id);
  const selectedId = selected?.id;
  const fetchItem = useCallback(() => selectedId ? library.request({ type: 'get', id: selectedId }) : Promise.resolve(undefined), [library, selectedId]);
  const current = useLibraryQuery({ bridge: library, read: fetchItem });
  const item = selectedItem(current, find({ id: selectedId }), selected);
  const open = (id: string) => {
    const details = id.startsWith('details:');
    const item = find({ id: details ? id.slice(8) : id });
    const views = readBridge({ win: window })?.views;
    if (!details && item && views && officeFileKind(item)) {
      void action.run({ work: async () => {
        const office = await views.request({ type: 'office', command: { type: 'library', id: item.id } });
        location.hash = officeHref(office);
      } });
    } else setSelected(item);
  };
  return { item, open, setSelected };
}

export default function LibraryPage({ media, library, pdf, sheets, tasks }: LibrarySurface & { media: boolean; sheets?: SheetsBridge; tasks?: TasksBridge }) {
  const state = useFilters({ library, media });
  const action = useLibraryAction();
  const { item, open, setSelected } = useLibrarySelection(library, state, action);
  if (item?.kind === 'image') return <LibraryItemDialog key={item.id} item={item} library={library} pdf={pdf} sheets={sheets} tasks={tasks} onClose={() => setSelected(undefined)} />;
  const pick = () => action.run({ work: async () => importMessage(await library.request({ type: 'pick' })) });
  return <div className="difm-library-page" onDragOver={(event) => event.preventDefault()}
    onDrop={(event) => dropFiles({ event, library, ...action })}>
    <PageHeading title={media ? 'Media' : 'Library Files'}
      actions={<button className="difm-button is-primary" disabled={action.busy}
        onClick={() => void pick()}>Import files</button>} />
    <p className="difm-library-drop">{action.busy ? 'Importing files…' : 'Drop files here to import them.'}</p>
    {action.error && <p role="alert">{action.error}</p>}
    {action.status && <p role="status">{action.status}</p>}
    <LibraryFilters state={state} />
    <LibraryResults state={state} media={media} library={library} onOpen={open} />
    {item && <LibraryItemDialog key={item.id} item={item} library={library} pdf={pdf} sheets={sheets} tasks={tasks} onClose={() => setSelected(undefined)} />}
  </div>;
}
