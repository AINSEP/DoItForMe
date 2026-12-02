import { useFormats, type Translate } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useCallback, useId, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import type { LibraryItem, LibraryKind } from '@difm/library';
import type { ConversationBridge } from '../../../contracts/bridge.ts';
import type { LibraryBridge } from '../../../contracts/library.ts';
import type { NotesBridge } from '../../../contracts/notes.ts';
import type { SheetsBridge } from '../../../contracts/sheets.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import { noteId } from '@difm/notes';
import { usePageHash } from '../notes/shared.ts';
import { Glyph } from '../../components/ShellChrome.tsx';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { LibraryItemDialog } from './LibraryItemDialog.tsx';
import { MediaThumbnail } from './MediaPreview.tsx';
import { formatSize, importMessage, useLibraryAction, useLibraryQuery, type LibrarySurface } from './library-state.ts';
import { LIBRARY_PANEL_ID } from './panels.ts';
import './library.css';

const pageSize = 24;
const tabs = [
  { id: 'all', label: 'All', kinds: undefined },
  { id: 'images', label: 'Images', kinds: ['image'] },
  { id: 'videos', label: 'Videos', kinds: ['video'] },
  { id: 'documents', label: 'Documents', kinds: ['document', 'other'] },
] as const satisfies readonly { id: string; label: string; kinds?: readonly LibraryKind[] }[];
type LibraryTab = typeof tabs[number];

function useLibraryRoute() {
  const hash = usePageHash();
  const [route = '', query] = hash.replace(/^#\/?/u, '').split('?');
  const [panel, candidate] = route.split('/');
  const requestedTab = new URLSearchParams(query).get('tab');
  const defaultTab = panel === 'pdfs' || panel === 'sheets' || panel === 'library-documents' ? tabs[3] : tabs[0];
  const tab = tabs.find(({ id }) => id === requestedTab) ?? defaultTab;
  const id = noteId.safeParse(candidate);
  const open = ({ itemId, targetTab = tab }: { itemId?: string; targetTab?: LibraryTab }) => {
    const record = itemId ? '/' + itemId : '';
    const filter = targetTab.id === 'all' ? '' : '?tab=' + targetTab.id;
    window.location.hash = '#/' + LIBRARY_PANEL_ID + record + filter;
  };
  return { tab, itemId: id.success ? id.data : undefined, open };
}

function LibraryTabs({ active, select, id }: { active: LibraryTab; select: (tab: LibraryTab) => void; id: string }) {
  const t = useT();
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.indexOf(active);
    const targets: Record<string, number> = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = targets[event.key];
    const next = target === undefined ? undefined : tabs[target];
    if (!next) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLButtonElement>('#' + CSS.escape(id + '-' + next.id))?.focus();
    select(next);
  };
  return <div className="difm-library-tabs" role="tablist" aria-label={t('File types')} onKeyDown={move}>
    {tabs.map((tab) => <button key={tab.id} className="difm-button" type="button" role="tab"
      id={id + '-' + tab.id} aria-controls={id + '-results'} aria-selected={tab === active}
      tabIndex={tab === active ? 0 : -1} onClick={() => select(tab)}>{t(tab.label)}</button>)}
  </div>;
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

function LibraryResults({ state, library, onOpen }: {
  state: ReturnType<typeof useFilters>; library: LibraryBridge; onOpen: (id: string) => void;
}) {
  const t = useT();
  if (state.result?.error) return <p role="alert">{t(state.result.error)}</p>;
  const page = state.result?.data;
  if (!page) return <p role="status">{t('Loading files…')}</p>;
  return <>
    {page.items.length === 0 ? <EmptyState title={t('No files found')} hint={t('Import a file or clear your filters.')} />
      : <ul className="difm-card-list difm-library-grid">{page.items.map((item) => <li key={item.id}>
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

type LibraryPageProps = LibrarySurface & {
  sheets?: SheetsBridge; tasks?: TasksBridge; notes?: NotesBridge; conversations?: ConversationBridge;
};

function OpenLibraryItem({ itemId, onClose, library, ...ports }: LibraryPageProps & { itemId: string; onClose: () => void }) {
  const t = useT();
  const read = useCallback(() => library.request({ type: 'get', id: itemId }), [library, itemId]);
  const result = useLibraryQuery({ bridge: library, read });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  if (!result) return <p role="status">{t('Opening file…')}</p>;
  if (!result.data) return <p role="status">{t('This Library item is unavailable.')}</p>;
  return <LibraryItemDialog key={result.data.id} item={result.data} library={library} {...ports} onClose={onClose} />;
}

export default function LibraryPage({ library, ...ports }: LibraryPageProps) {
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
  return <div className="difm-page difm-library-page" onDragOver={(event) => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  }} onDrop={(event) => dropFiles({ event, library, ...action, t, locale })}>
    <PageHeading title={t('Library')} actions={<button className="difm-button is-primary" disabled={action.busy}
      onClick={() => void pick()}>{t('Import files')}</button>} />
    <p className="difm-library-drop">{action.busy ? t('Importing files…') : t('Drop files here to import them.')}</p>
    {action.error && <p role="alert">{t(action.error)}</p>}
    {action.status && <p role="status">{t(action.status)}</p>}
    <LibraryTabs active={route.tab} select={select} id={id} />
    <LibraryFilters state={state} />
    <div role="tabpanel" id={id + '-results'} aria-labelledby={id + '-' + route.tab.id} tabIndex={0}>
      <LibraryResults state={state} library={library} onOpen={(itemId) => route.open({ itemId })} />
    </div>
    {route.itemId && <OpenLibraryItem itemId={route.itemId} library={library} {...ports} onClose={() => route.open({})} />}
  </div>;
}
