import { pageEntity, pageLibraryFilters } from '../../../features/first-call/renderer/index.ts';
import { useFormats, type Translate } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useCallback, useId, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import type { LibraryItem, LibraryKind } from '@difm/library';
import type { LibraryBridge } from '../../../contracts/library.ts';
import { openLibraryFile } from '../../../features/files/renderer/index.ts';
import { usePageHash } from '../notes/shared.ts';
import { TabBar, TabPanel } from '../../components/SectionTabs.tsx';
import { Glyph } from '../../components/ShellChrome.tsx';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { MediaThumbnail } from './MediaPreview.tsx';
import { formatSize, importMessage, useLibraryAction, useLibraryQuery } from './library-state.ts';
import { LIBRARY_PANEL_ID, MEDIA_PANEL_ID } from './panels.ts';
import './library.css';

const pageSize = 24;
const libraryEntity = (id: string) => pageEntity({ kind: 'library', id, revision: null, reference: 'LIB:' + id });
const tabs = [
  { id: 'all', label: 'All', icon: <Glyph name="apps-line" />, kinds: undefined },
  { id: 'media', label: 'Media', icon: <Glyph name="image-line" />, kinds: ['image', 'video'] },
  { id: 'images', label: 'Images', icon: <Glyph name="image-line" />, kinds: ['image'] },
  { id: 'videos', label: 'Videos', icon: <Glyph name="film-line" />, kinds: ['video'] },
  { id: 'documents', label: 'Documents', icon: <Glyph name="file-text-line" />, kinds: ['document', 'other'] },
] as const satisfies readonly { id: string; label: string; icon: ReactNode; kinds?: readonly LibraryKind[] }[];
type LibraryTab = typeof tabs[number];

function useLibraryRoute() {
  const hash = usePageHash();
  const [route = '', query] = hash.replace(/^#\/?/u, '').split('?');
  const [panel] = route.split('/');
  const requestedTab = new URLSearchParams(query).get('tab');
  const defaultTab = panel === MEDIA_PANEL_ID ? tabs[1] : ['sheets', 'library-documents'].includes(panel ?? '') ? tabs[4] : tabs[0];
  const tab = tabs.find(({ id }) => id === requestedTab) ?? defaultTab;
  const open = ({ targetTab = tab }: { targetTab?: LibraryTab }) => {
    const panelId = targetTab.id === 'media' && panel === MEDIA_PANEL_ID ? MEDIA_PANEL_ID : LIBRARY_PANEL_ID;
    const filter = targetTab.id === 'all' || panelId === MEDIA_PANEL_ID ? '' : '?tab=' + targetTab.id;
    window.location.hash = '#/' + panelId + filter;
  };
  return { tab, open };
}

type ItemList = { items: LibraryItem[]; onOpen: (id: string) => void };

function DocumentList({ items, onOpen }: ItemList) {
  const { t, locale } = useFormats();
  return <table className="difm-library-table">
    <thead><tr><th scope="col">{t('Name')}</th><th scope="col">{t('Tags')}</th><th scope="col">{t('Size')}</th></tr></thead>
    <tbody>{items.map((item) => <tr key={item.id} {...libraryEntity(item.id)}>
      <td><button className="difm-library-document" onClick={() => onOpen(item.id)}>{item.name}</button>
</td>
      <td>{item.tags.join(' · ')}</td><td>{formatSize(item, locale)}</td>
    </tr>)}</tbody>
  </table>;
}

function FileTile({ item, library, onOpen }: { item: LibraryItem; library: LibraryBridge; onOpen: (id: string) => void }) {
  const { locale } = useFormats();
  const media = item.kind === 'image' || item.kind === 'video';
  return <button type="button" className="difm-card difm-library-tile" onClick={() => onOpen(item.id)}>
    {media ? <MediaThumbnail item={item} library={library} /> : <div className="difm-library-thumbnail difm-library-file-icon">
      <Glyph name={item.mime === 'application/pdf' ? 'file-pdf-2-line' : 'file-text-line'} />
    </div>}
    <span className="difm-library-filename" title={item.name}>{item.name}</span>
    <small>{item.tags.length ? item.tags.join(' · ') : formatSize(item, locale)}</small>
  </button>;
}

function useFilters({ library, tab }: { library: LibraryBridge; tab: LibraryTab }) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [page, setPage] = useState({ tab, offset: 0 });
  const offset = page.tab === tab ? page.offset : 0;
  const read = useCallback(() => library.request({ type: 'list',
    filter: { query, tag, kinds: tab.kinds, limit: pageSize, offset },
  }), [library, tab, query, tag, offset]);
  const result = useLibraryQuery({ bridge: library, read });
  const change = ({ field, value }: { field: 'query' | 'tag'; value: string }) => {
    setPage({ tab, offset: 0 });
    (field === 'tag' ? setTag : setQuery)(value);
  };
  return {
    query, tag, offset, change, result,
    resetPage: () => setPage({ tab, offset: 0 }),
    move: (by: number) => setPage({ tab, offset: offset + by * pageSize }),
  };
}

function LibraryFilters({ state }: { state: ReturnType<typeof useFilters> }) {
  const t = useT();
  return <div className="difm-library-controls difm-library-filters">
    <input type="search" aria-label={t('Search library')} placeholder={t('Search names and tags')} value={state.query} maxLength={240}
      onChange={(event) => state.change({ field: 'query', value: event.target.value })} />
    <input type="text" aria-label={t('Filter by tag')} placeholder={t('Filter by tag')} value={state.tag} maxLength={48}
      onChange={(event) => state.change({ field: 'tag', value: event.target.value })} />
  </div>;
}

function LibraryResults({ state, documents, library, onOpen }: {
  state: ReturnType<typeof useFilters>; documents: boolean; library: LibraryBridge; onOpen: (id: string) => void;
}) {
  const t = useT();
  if (state.result?.error) return <p role="alert">{t(state.result.error)}</p>;
  const page = state.result?.data;
  if (!page) return <p role="status">{t('Loading files…')}</p>;
  return <>
    {page.items.length === 0 ? <EmptyState title={t('No files found')} hint={t('Import a file or clear your filters.')} />
      : documents ? <DocumentList items={page.items} onOpen={onOpen} /> : <ul className="difm-card-list difm-library-grid">{page.items.map((item) => <li key={item.id} {...libraryEntity(item.id)}>
        <FileTile item={item} library={library} onOpen={onOpen} />
      </li>)}</ul>}
    {(state.offset > 0 || page.more) && <nav className="difm-library-controls" aria-label={t('Library pages')}>
      <button className="difm-button" disabled={state.offset === 0} onClick={() => state.move(-1)}>{t('Previous')}</button>
      <button className="difm-button" disabled={!page.more} onClick={() => state.move(1)}>{t('Next')}</button>
    </nav>}
  </>;
}

function dropFiles({ event, busy, library, run, t, locale }: {
  event: DragEvent; busy: boolean; library: LibraryBridge; t: Translate; locale: string; run: ReturnType<typeof useLibraryAction>['run'];
}) {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  if (busy) return;
  const files = Array.from(event.dataTransfer.files);
  if (files.length) void run({ work: async () => importMessage(await library.drop({ files }), t, locale) });
}

export default function LibraryPage({ library }: { library: LibraryBridge }) {
  const { t, locale } = useFormats();
  const route = useLibraryRoute();
  const state = useFilters({ library, tab: route.tab });
  const action = useLibraryAction();
  const id = useId();
  const select = (targetTab: LibraryTab) => {
    if (targetTab === route.tab) return;
    state.resetPage();
    route.open({ targetTab });
  };
  const pick = () => action.run({ work: async () => importMessage(await library.request({ type: 'pick' }), t, locale) });
  return <div className="difm-page difm-library-page" {...pageLibraryFilters({
    query: state.query, tag: state.tag, offset: state.offset, kinds: route.tab.kinds ? [...route.tab.kinds] : undefined,
  })} onDragOver={(event) => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  }} onDrop={(event) => dropFiles({ event, library, ...action, t, locale })}>
    <PageHeading title={route.tab.id === 'media' ? t('Media') : t('Library')} actions={<button className="difm-button is-primary" disabled={action.busy}
      onClick={() => void pick()}>{t('Import files')}</button>} />
    <p className="difm-library-drop">{action.busy ? t('Importing files…') : t('Drop files here to import them.')}</p>
    {action.error && <p role="alert">{t(action.error)}</p>}
    {action.status && <p role="status">{action.status}</p>}
    <TabBar tabs={tabs} active={route.tab.id} select={(id) => select(tabs.find((tab) => tab.id === id) ?? tabs[0])}
      group={id} label={t('File types')} />
    <LibraryFilters state={state} />
    <TabPanel group={id} active={route.tab.id}>
      <LibraryResults state={state} documents={route.tab.id === 'documents'} library={library} onOpen={openLibraryFile} />
    </TabPanel>
  </div>;
}
