import { useT } from '@jini-ai/ui';
import type { DragEvent, KeyboardEvent } from 'react';
import { IconButton } from '../../../renderer/components/ShellChrome.tsx';
import { EmptyState, PageHeading } from '../../../renderer/pages/PageLayout.tsx';
import { FilesBrowser } from './FilesBrowser.tsx';
import { ContextMenu } from './FilesMenu.tsx';
import { FolderTree } from './FolderTree.tsx';
import { MoveDialog } from './MoveDialog.tsx';
import { FilesDnd, useFolderDrop } from './files-dnd.tsx';
import { handleFilesKey } from './files-keys.ts';
import { menuEntries } from './files-menu-entries.ts';
import { commitRename, dropTargetFolder, filesCommands, menuRows, openMenu, useFilesPage, type FilesPageState } from './use-files-page.ts';
import type { FilesPorts } from './use-files.ts';
import './files.css';

function Crumb({ folder, label, current, go }: { folder: string | null; label: string; current: boolean; go: () => void }) {
  const drop = useFolderDrop(`crumb:${folder ?? 'root'}`, folder);
  return <li><button ref={drop.setNodeRef} type="button" className="difm-files-crumb" data-over={drop.over || undefined}
    data-drop-folder={folder ?? 'root'} aria-current={current ? 'location' : undefined} onClick={go}>{label}</button></li>;
}

function Breadcrumbs({ state }: { state: FilesPageState }) {
  const t = useT();
  if (state.place.all) return <p className="difm-files-crumbs-label">{t('All files')}</p>;
  return <nav aria-label={t('Folder path')}><ol className="difm-files-crumbs">
    <Crumb folder={null} label={t('Files')} current={!state.trail.length} go={() => state.place.go(null)} />
    {state.trail.map((folder, index) => <Crumb key={folder.id} folder={folder.id} label={folder.name}
      current={index === state.trail.length - 1} go={() => state.place.go(folder.id)} />)}
  </ol></nav>;
}

function SearchBox({ state }: { state: FilesPageState }) {
  const t = useT();
  const { search, setSearch } = state;
  return <div className="difm-files-search" role="search">
    <input ref={state.searchInput} type="search" value={search.query} maxLength={200} aria-label={t('Search files')}
      placeholder={search.everywhere ? t('Search everywhere') : t('Search this folder')}
      onChange={(event) => setSearch({ ...search, query: event.target.value })}
      onKeyDown={(event) => { if (event.key === 'Escape' && search.query) { event.preventDefault(); setSearch({ ...search, query: '' }); } }} />
    <IconButton label={t('Search everywhere')} icon="global-line" aria-pressed={search.everywhere}
      onClick={() => setSearch({ ...search, everywhere: !search.everywhere })} />
  </div>;
}

function Toolbar({ state }: { state: FilesPageState }) {
  const t = useT();
  const commands = filesCommands(state);
  const parent = state.trail.at(-2)?.id ?? null;
  return <div className="difm-files-bar">
    <IconButton label={t('Enclosing folder')} icon="arrow-up-line" disabled={state.place.all || !state.trail.length} onClick={() => state.place.go(parent)} />
    <Breadcrumbs state={state} />
    <span className="difm-files-bar-gap" />
    <SearchBox state={state} />
    <div className="difm-files-segment" role="group" aria-label={t('View')}>
      <IconButton label={t('View as list')} icon="list-unordered" aria-pressed={state.view === 'list'} onClick={() => commands.view('list')} />
      <IconButton label={t('View as icons')} icon="layout-grid-line" aria-pressed={state.view === 'grid'} onClick={() => commands.view('grid')} />
    </div>
    <IconButton label={t('New folder')} icon="folder-add-line" disabled={state.action.busy} onClick={commands.newFolder} />
    <IconButton label={t('File actions')} icon="more-line" aria-haspopup="menu"
      onClick={(event) => {
        const anchor = event.currentTarget.getBoundingClientRect();
        state.overlays.setMenu({ x: anchor.left, y: anchor.bottom, ids: [...state.selection.selected] });
      }} />
    <IconButton label={t('Upload files')} icon="upload-2-line" disabled={state.action.busy} onClick={commands.upload} />
  </div>;
}

function keyCommands(state: FilesPageState) {
  const commands = filesCommands(state);
  const selected = () => {
    const focus = (document.activeElement as HTMLElement | null)?.dataset.rowId;
    return state.selection.selected.size ? [...state.selection.selected] : focus ? [focus] : [];
  };
  const single = (run: (id: string) => void) => () => { const [id] = selected(); if (id && selected().length === 1) run(id); };
  return {
    order: state.order, selection: state.selection,
    columns: () => (state.view === 'grid' ? getComputedStyle(document.querySelector('.difm-files-grid') ?? document.body).gridTemplateColumns.split(' ').length || 1 : 1),
    open: () => { for (const id of selected().slice(0, 1)) commands.open(id); },
    look: single(commands.open),
    remove: () => { if (state.selection.selected.size) commands.remove(selected()); },
    rename: single(commands.rename), duplicate: single(commands.duplicate), newFolder: commands.newFolder,
    up: () => { if (!state.place.all && state.trail.length) state.place.go(state.trail.at(-2)?.id ?? null); },
    search: () => state.searchInput.current?.focus(),
  };
}

function osDrop(state: FilesPageState, event: DragEvent) {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  const files = Array.from(event.dataTransfer.files);
  if (files.length && !state.action.busy) void state.actions.upload(files, dropTargetFolder(event.target, state.folder));
}

function Content({ state }: { state: FilesPageState }) {
  const t = useT();
  if (state.error && !state.snapshot) return <p role="alert">{t(state.error)}</p>;
  if (!state.snapshot) return <p role="status">{t('Loading files…')}</p>;
  const label = state.place.all ? t('All files') : state.trail.at(-1)?.name ?? t('Files');
  if (!state.rows.length) {
    return <div className="difm-files-scroll" onContextMenu={(event) => { event.preventDefault(); openMenu(state, event); }}>
      {state.search.query.trim() ? <EmptyState title={t('No matches')} hint={t('Try another name, or search everywhere.')} />
        : <EmptyState title={t('This folder is empty')} hint={t('Drop files here, or ask the assistant to sort your files into folders.')} />}
    </div>;
  }
  return <FilesBrowser rows={state.rows} view={state.view} label={label} selection={state.selection} renaming={state.overlays.renaming}
    library={state.ports.library} where={state.where} sort={state.sort} setSort={(key) => filesCommands(state).sort(key)}
    open={(id) => filesCommands(state).open(id)} menu={(event, id) => openMenu(state, event, id)} commitRename={(id, name) => commitRename(state, id, name)} />;
}

function StatusBar({ state }: { state: FilesPageState }) {
  const t = useT();
  const total = state.rows.length;
  const chosen = state.selection.selected.size;
  const text = chosen ? t('{selected} of {count} selected', { selected: chosen, count: total }) : total === 1 ? t('1 item') : t('{count} items', { count: total });
  return <footer className="difm-files-status">
    <span>{text}</span>
    {state.action.busy && <span role="status">{t('Working…')}</span>}
    {state.action.status && <span role="status">{state.action.status}</span>}
    {state.action.error && <span role="alert" className="difm-files-error">{t(state.action.error)}</span>}
  </footer>;
}

function Overlays({ state }: { state: FilesPageState }) {
  const t = useT();
  const { overlays, snapshot } = state;
  return <>
    {overlays.menu && <ContextMenu anchor={overlays.menu} label={t('File actions')} entries={menuEntries(menuRows(state, overlays.menu.ids), filesCommands(state), t)} onClose={overlays.closeMenu} />}
    {overlays.moving && snapshot && <MoveDialog ids={overlays.moving} folders={snapshot.folders} current={state.folder} onClose={() => overlays.setMoving(undefined)}
      onMove={(folder) => { const ids = overlays.moving!; overlays.setMoving(undefined); void state.actions.moveTo(ids, folder); }} />}
  </>;
}

/** Finder-style folders over every saved file, doc, sheet, deck, design board and page. */
export default function FilesPage({ ports }: { ports: FilesPorts }) {
  const t = useT();
  const state = useFilesPage(ports);
  const title = state.place.all ? t('All files') : state.trail.at(-1)?.name ?? t('Files');
  return <div className="difm-page difm-files-page" onKeyDown={(event: KeyboardEvent) => handleFilesKey(event, keyCommands(state))}
    onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }} onDrop={(event) => osDrop(state, event)}>
    <PageHeading title={title} />
    <FilesDnd snapshot={state.snapshot} selected={state.selection.selected} select={state.selection.set} moveTo={(ids, folder) => void state.actions.moveTo(ids, folder)}>
      <Toolbar state={state} />
      <div className="difm-files-layout">
        <FolderTree folders={state.snapshot?.folders ?? []} current={state.folder} all={state.place.all} go={state.place.go} showAll={state.place.showAll}
          menu={(event, id) => { event.preventDefault(); state.selection.set([id]); state.overlays.setMenu({ x: event.clientX, y: event.clientY, ids: [id] }); }} />
        <section className="difm-files-main" aria-label={title}><Content state={state} /></section>
      </div>
    </FilesDnd>
    <StatusBar state={state} />
    <input ref={state.uploadInput} type="file" multiple hidden onChange={(event) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (files.length) void state.actions.upload(files, state.folder);
    }} />
    <Overlays state={state} />
  </div>;
}
