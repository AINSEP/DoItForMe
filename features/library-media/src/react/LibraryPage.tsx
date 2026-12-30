import { RemixIcon as Glyph, useI18n, useT } from '@jini-ai/ui';
import type { ComponentType, DragEventHandler } from 'react';
import { LIBRARY_PANEL_ID, MEDIA_PANEL_ID, type ContextEntity, type LibraryFilters as FilterSnapshot, type LibraryImport } from '@difm/contracts';
import { lazy, Suspense, useCallback, useId, useState } from 'react';
import type { ReactNode } from 'react';
import type { LibraryItem, LibraryKind } from '@difm/contracts';
import type { LibraryBridge, LibraryViewActions } from './library-state.js';
import { MediaThumbnail } from './MediaPreview.js';
import { formatSize, useLibraryAction, useLibraryQuery } from './library-state.js';
import { CardActionButtons, CardDialog, InlineCardRename, type CardFileActions, type CardRequest, type FileDialogPort, type IconButtonPort } from './files/CardActions.js';
import { useHeldRenames } from './files/held-renames.js';
import './library.css';

const pageSize = 24;
const LibraryLightbox = lazy(() => import('./LibraryLightbox.js'));

const tabs = [
  { id: 'all', label: 'All', icon: <Glyph name="apps-line" />, kinds: undefined },
  { id: 'media', label: 'Media', icon: <Glyph name="image-line" />, kinds: ['image', 'video'] },
  { id: 'images', label: 'Images', icon: <Glyph name="image-line" />, kinds: ['image'] },
  { id: 'videos', label: 'Videos', icon: <Glyph name="film-line" />, kinds: ['video'] },
  { id: 'documents', label: 'Documents', icon: <Glyph name="file-text-line" />, kinds: ['document', 'other'] },
] as const satisfies readonly { id: string; label: string; icon: ReactNode; kinds?: readonly LibraryKind[] }[];
type LibraryTab = typeof tabs[number];

function libraryRoute({ hash, navigate }: { hash: string; navigate: (hash: string) => void }) {
  const [route = '', query] = hash.replace(/^#\/?/u, '').split('?');
  const [panel] = route.split('/');
  const requestedTab = new URLSearchParams(query).get('tab');
  const defaultTab = panel === MEDIA_PANEL_ID ? tabs[1] : ['sheets', 'library-documents'].includes(panel ?? '') ? tabs[4] : tabs[0];
  const tab = tabs.find(({ id }) => id === requestedTab) ?? defaultTab;
  const open = ({ targetTab = tab }: { targetTab?: LibraryTab }) => {
    const panelId = targetTab.id === 'media' && panel === MEDIA_PANEL_ID ? MEDIA_PANEL_ID : LIBRARY_PANEL_ID;
    const filter = targetTab.id === 'all' || panelId === MEDIA_PANEL_ID ? '' : '?tab=' + targetTab.id;
    navigate('#/' + panelId + filter);
  };
  return { tab, open };
}

type CardPorts = { IconButton: IconButtonPort; request: (request: CardRequest) => void; renameFor: (item: LibraryItem) => ReactNode };
type ItemList = { items: LibraryItem[]; onOpen: (id: string) => void; libraryEntity: (id: string) => Record<string, string>; card?: CardPorts };

const libraryCard = (item: LibraryItem) => ({ key: 'library:' + item.id, name: item.name, keepExtension: true, canRename: true, canDelete: true });

function ItemActions({ item, card, useTHook = useT }: { item: LibraryItem; card?: CardPorts } & { useTHook?: typeof useT }) {
  const t = useTHook();
  if (!card) return null;
  return <CardActionButtons file={libraryCard(item)} IconButton={card.IconButton} t={t} request={card.request} />;
}

function DocumentList({ items, onOpen, libraryEntity, card, useI18nHook = useI18n }: ItemList & { useI18nHook?: typeof useI18n }) {
  const { t, locale } = useI18nHook();
  return <table className="difm-library-table">
    <thead><tr><th scope="col">{t('Name')}</th><th scope="col">{t('Tags')}</th><th scope="col">{t('Size')}</th>
      {card && <th scope="col"><span className="difm-visually-hidden">{t('Actions')}</span></th>}</tr></thead>
    <tbody>{items.map((item) => <tr key={item.id} {...libraryEntity(item.id)}>
      <td>{card?.renameFor(item) ?? <button className="difm-library-document" onClick={() => onOpen(item.id)}>{item.name}</button>}</td>
      <td>{item.tags.join(' · ')}</td><td>{formatSize(item, locale)}</td>
      {card && <td className="difm-library-row-actions"><ItemActions item={item} card={card} /></td>}
    </tr>)}</tbody>
  </table>;
}

function fileIcon(mime: string) {
  if (mime === 'application/pdf') return 'file-pdf-2-line';
  return mime.startsWith('audio/') ? 'music-2-line' : 'file-text-line';
}

function FileTile({ item, library, onOpen, editing, useI18nHook = useI18n }: { item: LibraryItem; library: LibraryBridge; onOpen: (id: string) => void; editing?: boolean } & { useI18nHook?: typeof useI18n }) {
  const { locale } = useI18nHook();
  const media = item.kind === 'image' || item.kind === 'video';
  return <button type="button" className="difm-card difm-library-tile" aria-label={editing ? item.name : undefined} onClick={() => onOpen(item.id)}>
    {media ? <MediaThumbnail item={item} library={library} /> : <div className="difm-library-thumbnail difm-library-file-icon">
      <Glyph name={fileIcon(item.mime)} />
    </div>}
    {!editing && <span className="difm-library-filename" title={item.name}>{item.name}</span>}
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

function LibraryFilters({ state, useTHook = useT }: { state: ReturnType<typeof useFilters> } & { useTHook?: typeof useT }) {
  const t = useTHook();
  return <div className="difm-library-controls difm-library-filters">
    <input type="search" aria-label={t('Search library')} placeholder={t('Search names and tags')} value={state.query} maxLength={240}
      onChange={(event) => state.change({ field: 'query', value: event.target.value })} />
    <input type="text" aria-label={t('Filter by tag')} placeholder={t('Filter by tag')} value={state.tag} maxLength={48}
      onChange={(event) => state.change({ field: 'tag', value: event.target.value })} />
  </div>;
}

function LibraryResults({ state, documents, library, onOpen, libraryEntity, card, EmptyState, showEmpty, actions, readImage, useTHook = useT }: {
  state: ReturnType<typeof useFilters>; documents: boolean; library: LibraryBridge; onOpen: ItemList['onOpen']; card?: CardPorts;
  libraryEntity: ItemList['libraryEntity']; EmptyState: LibraryPagePorts['EmptyState']; showEmpty: boolean;
  actions: LibraryViewActions; readImage?: LibraryPagePorts['readImage'];
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  if (state.result?.error) return <p role="alert">{t(state.result.error)}</p>;
  const page = state.result?.data;
  if (!page) return <p role="status">{t('Loading files…')}</p>;
  return <>
    {page.items.length ? <FileResults items={page.items} documents={documents} library={library} actions={actions} readImage={readImage}
      onOpen={onOpen} libraryEntity={libraryEntity} card={card} />
      : showEmpty && <EmptyState title={t('No files found')} hint={t('Import a file or clear your filters.')} />}
    {(state.offset > 0 || page.more) && <nav className="difm-library-controls" aria-label={t('Library pages')}>
      <button className="difm-button" disabled={state.offset === 0} onClick={() => state.move(-1)}>{t('Previous')}</button>
      <button className="difm-button" disabled={!page.more} onClick={() => state.move(1)}>{t('Next')}</button>
    </nav>}
  </>;
}

function FileResults({ documents, library, actions, readImage, ...props }: ItemList & {
  documents: boolean; library: LibraryBridge; actions: LibraryViewActions; readImage?: LibraryPagePorts['readImage'];
}) {
  const [gallery, setGallery] = useState<{ items: LibraryItem[]; index: number; open: boolean }>();
  if (documents) return <DocumentList {...props} />;
  const open = (id: string) => {
    const items = props.items.filter(({ kind }) => kind === 'image' || kind === 'video');
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) props.onOpen(id);
    else setGallery({ items, index, open: true });
  };
  return <>
    <ul className="difm-card-list difm-library-grid">{props.items.map((item) => {
      const rename = props.card?.renameFor(item);
      return <li key={item.id} className="difm-library-card" {...props.libraryEntity(item.id)}>
        <FileTile item={item} library={library} onOpen={open} editing={Boolean(rename)} />
        {rename}
        <ItemActions item={item} card={props.card} />
      </li>;
    })}</ul>
    {gallery && <Suspense fallback={null}>
      <LibraryLightbox item={gallery.items[gallery.index]!} library={library} actions={actions} readImage={readImage}
        open={gallery.open} index={gallery.index} count={gallery.items.length} edit={props.onOpen}
        close={() => setGallery({ ...gallery, open: false })} navigate={(index) => setGallery({ ...gallery, index })} />
    </Suspense>}
  </>;
}

type FormatImport = (result: LibraryImport, t: ReturnType<typeof useT>, locale: string) => string;
export type LibraryPagePorts = {
  usePageHash: () => string;
  StickySearch?: ComponentType<{ query: string; children: (showEmpty: boolean) => ReactNode }>;
  navigate: (hash: string) => void;
  openFile: (id: string) => void;
  readImage?: (id: string) => Promise<Uint8Array | undefined>;
  pageEntity: (entity: ContextEntity) => Record<string, string>;
  pageLibraryFilters: (filters: FilterSnapshot) => Record<string, string>;
  importMessage: FormatImport;
  useFileDrop: (receive: (files: File[]) => void, disabled?: boolean) => {
    over: boolean; handlers: Partial<Record<'onDragOverCapture' | 'onDragLeaveCapture' | 'onDropCapture', DragEventHandler>> & { 'data-file-drag'?: boolean };
  };
  FileDropHint: ComponentType<{ label: string; over?: boolean; busy?: boolean }>;
  TabBar: ComponentType<{ tabs: readonly { id: string; label: string; icon: ReactNode }[]; active: string;
    select: (id: string) => void; group: string; label: string }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
  PageHeading: ComponentType<{ title: string; actions: ReactNode }>;
  EmptyState: ComponentType<{ title: string; hint: string }>;
  /** Edit and Trash on each card; omitted where the files commands are unavailable. */
  cards?: { IconButton: IconButtonPort; Dialog: FileDialogPort; actions: CardFileActions };
};

function StickyMatches({ Search, query, tag, tab, children }: { Search: LibraryPagePorts['StickySearch']; query: string; tag: string; tab: string;
  children: (showEmpty: boolean) => ReactNode }) {
  if (!Search || !query.trim() || tag.trim() || (tab !== 'all' && tab !== 'documents')) return children(true);
  return <Search query={query}>{children}</Search>;
}

/** Shown only while files are dragged over the page or importing, so there is no permanent drop strip. */
function ImportHint({ Hint, label, over, busy }: { Hint: LibraryPagePorts['FileDropHint']; label: string; over: boolean; busy: boolean }) {
  return over || busy ? <Hint label={label} over={over} busy={busy} /> : null;
}

/** Library cards use an inline rename form and show a status line after a file moves to Trash. */
function useLibraryCards(cards: LibraryPagePorts['cards'], action: ReturnType<typeof useLibraryAction>, t: ReturnType<typeof useI18n>['t'],
  useRenamesHook = useHeldRenames) {
  const renames = useRenamesHook();
  const [request, setRequest] = useState<CardRequest>();
  if (!cards) return { card: undefined, dialog: null };
  const cardActions: CardFileActions = {
    rename: async (file, name) => { await cards.actions.rename(file, name); },
    trash: async (file) => {
      await cards.actions.trash(file);
      void action.run({ work: async () => t('Moved {name} to Trash.', { name: file.name }) });
    },
  };
  const close = () => {
    setRequest((current) => current === request ? undefined : current);
    request?.opener?.focus();
  };
  const renameFor = (item: LibraryItem) => request?.mode === 'edit' && request.file.key === libraryCard(item).key
    ? <InlineCardRename file={request.file} hold={renames(request.file.key)} rename={cardActions.rename} close={close} t={t} IconButton={cards.IconButton} /> : null;
  const dialog = <CardDialog request={request} actions={cardActions} Dialog={cards.Dialog} t={t} close={close} />;
  return { card: { IconButton: cards.IconButton, request: setRequest, renameFor }, dialog };
}

export function LibraryPage({ library, actions, usePageHash, useFileDrop, navigate, openFile, readImage, pageEntity, pageLibraryFilters,
  importMessage, PageHeading, EmptyState, FileDropHint, StickySearch, TabBar, TabPanel, cards, useI18nHook = useI18n, useFiltersHook = useFilters, useLibraryActionHook = useLibraryAction, useCardsHook = useLibraryCards }: LibraryPagePorts & { library: LibraryBridge; actions: LibraryViewActions } & { useI18nHook?: typeof useI18n; useFiltersHook?: typeof useFilters; useLibraryActionHook?: typeof useLibraryAction; useCardsHook?: typeof useLibraryCards }) {
  const { t, locale } = useI18nHook();
  const route = libraryRoute({ hash: usePageHash(), navigate });
  const libraryEntity = (id: string) => pageEntity({ kind: 'library', id, revision: null, reference: 'LIB:' + id });
  const state = useFiltersHook({ library, tab: route.tab });
  const action = useLibraryActionHook();
  const id = useId();
  const { card, dialog } = useCardsHook(cards, action, t);
  const drop = useFileDrop((files) => {
    state.resetPage();
    void action.run({ work: async () => importMessage(await actions.upload(files), t, locale) });
  }, action.busy);
  const select = (targetTab: LibraryTab) => {
    if (targetTab === route.tab) return;
    state.resetPage();
    route.open({ targetTab });
  };
  const pick = () => action.run({ work: async () => importMessage(await actions.run({ type: 'pick' }), t, locale) });
  return <div className="difm-page difm-library-page" {...pageLibraryFilters({
    query: state.query, tag: state.tag, offset: state.offset, kinds: route.tab.kinds ? [...route.tab.kinds] : undefined,
  })} {...drop.handlers}>
    <PageHeading title={route.tab.id === 'media' ? t('Media') : t('Library')} actions={<button className="difm-button is-primary" disabled={action.busy}
      onClick={() => void pick()}>{t('Import files')}</button>} />
    <ImportHint Hint={FileDropHint} label={t('Drop files here to import them.')} over={drop.over} busy={action.busy} />
    {action.error && <p role="alert">{t(action.error)}</p>}
    {action.status && <p role="status">{action.status}</p>}
    <TabBar tabs={tabs} active={route.tab.id} select={(id) => select(tabs.find((tab) => tab.id === id) ?? tabs[0])}
      group={id} label={t('File types')} />
    <LibraryFilters state={state} />
    <TabPanel group={id} active={route.tab.id}>
      <StickyMatches Search={StickySearch} query={state.query} tag={state.tag} tab={route.tab.id}>
        {(showEmpty) => <LibraryResults state={state} documents={route.tab.id === 'documents'} library={library} actions={actions} readImage={readImage} onOpen={openFile}
          libraryEntity={libraryEntity} card={card} EmptyState={EmptyState} showEmpty={showEmpty} />}
      </StickyMatches>
    </TabPanel>
    {dialog}
  </div>;
}
