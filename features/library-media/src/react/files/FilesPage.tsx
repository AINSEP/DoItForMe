import type { FilesUi } from './ui.js';
import { useI18n, useT } from '@jini-ai/ui';
import { useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { FileFolder, FilesSnapshot, FilesView } from '@difm/contracts/files';
import { FilesBrowser } from './FilesBrowser.js';
import { CardDialog, InlineCardRename, cardFileActions, type CardRequest } from './CardActions.js';
import { useHeldRenames } from './held-renames.js';
import { ItemPicker, ManageRow, NewFolder } from './FolderPanels.js';
import { acceptFolderDrop, dropIntoFolder, uploadToFolder } from './folder-drag.js';
import { directRows, folderLayout, folderPath, folderRow, itemRow, sortRows, type Row } from './files-model.js';
import { useFileAction, useFilesSnapshot, type FilesPorts } from './use-files.js';
import { useFilesView, useFolderSearch } from './use-files-page.js';
import './files.css';

function Breadcrumbs({ useTHook = useT, trail, open }: { trail: FileFolder[]; open: (folder: string | null) => void } & { useTHook?: typeof useT }) {
  const t = useTHook();
  if (!trail.length) return null;
  return <nav className="difm-folders-crumbs" aria-label={t('Folder path')}>
    <button type="button" onClick={() => open(null)}>{t('Folders')}</button>
    {trail.map(({ id, name }, index) => <span key={id}>
      <Glyph name="arrow-right-s-line" size={14} />
      {index === trail.length - 1 ? <span aria-current="location" title={name}>{name}</span>
        : <button type="button" onClick={() => open(id)} title={name}>{name}</button>}
    </span>)}
  </nav>;
}

function useFolderRows(ports: FilesPorts, snapshot: FilesSnapshot | undefined, folderId: string | null, preferences: FilesView) {
  const { locale } = useI18n();
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('');
  const [all, setAll] = useState(false);
  const everywhere = !folderId || all;
  const { searching, matches, error } = useFolderSearch(ports.files, snapshot, folderId, query, label, everywhere);
  const filtered = useMemo(() => searching ? matches : snapshot && directRows(snapshot, folderId), [searching, matches, snapshot, folderId]);
  const rows = useMemo(() => filtered ? sortRows(filtered, preferences, locale) : [], [filtered, preferences, locale]);
  const tags = useMemo(() => availableLabels(snapshot, locale), [snapshot, locale]);
  const globalSearch = everywhere && searching;
  return { rows, query, setQuery, label, setLabel, all, setAll, everywhere, globalSearch, searching, loading: !filtered, error, tags };
}

function availableLabels(snapshot: FilesSnapshot | undefined, locale: string) {
  const labels = new Map<string, string>();
  if (!snapshot) return [];
  const filed = snapshot.items.filter(({ folderId }) => folderId);
  for (const entry of [...snapshot.folders, ...filed]) {
    for (const tag of entry.tags ?? []) labels.set(tag.normalize('NFC').toLowerCase(), tag);
  }
  return [...labels.values()].sort((a, b) => a.localeCompare(b, locale));
}

function FolderFilters({ useTHook = useT, ui, filtering, inside, children }: { filtering: ReturnType<typeof useFolderRows>; inside: boolean; children?: ReactNode } & { useTHook?: typeof useT; ui: FilesUi }) {
  const { IconButton } = ui;
  const t = useTHook();
  const { query, setQuery, label, setLabel, all, setAll, everywhere, tags } = filtering;
  return <div className="difm-folders-filters" role="search">
    <div className="difm-folders-search-field"><Glyph name="search-line" size={16} />
      <input type="search" value={query} maxLength={240} aria-label={t('Search folders and items')}
        placeholder={t(everywhere ? 'Search folders and items' : 'Search this folder')} onChange={(event) => setQuery(event.target.value)} />
    </div>
    {inside && <IconButton icon="global-line" label={t('Search all folders')} aria-pressed={all} onClick={() => setAll(!all)} />}
    <select aria-label={t('Filter by label')} value={label} onChange={(event) => setLabel(event.target.value)}>
      <option value="">{t('All labels')}</option>
      {label && !tags.includes(label) && <option value={label}>{label}</option>}
      {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
    </select>
    {children}
  </div>;
}

function LayoutSwitch({ useTHook = useT, ui, layout, choose }: { layout: 'list' | 'grid'; choose: (layout: 'list' | 'grid') => void } & { useTHook?: typeof useT; ui: FilesUi }) {
  const { IconButton } = ui;
  const t = useTHook();
  return <span className="difm-folders-view-switch" role="group" aria-label={t('Layout')}>
    <IconButton icon="list-check" label={t('List view')} aria-pressed={layout === 'list'} onClick={() => choose('list')} />
    <IconButton icon="layout-grid-line" label={t('Grid view')} aria-pressed={layout === 'grid'} onClick={() => choose('grid')} />
  </span>;
}

function getManagedRow(editing: 'new' | Row | undefined, snapshot: FilesSnapshot | undefined) {
  if (!snapshot || !editing || editing === 'new') return;
  if (editing.type === 'folder') {
    const folder = snapshot.folders.find(({ id }) => id === editing.folder.id);
    return folder && folderRow(folder);
  }
  const entry = snapshot.items.find(({ key, folderId }) => key === editing.entry.key && folderId === editing.entry.folderId);
  return entry && itemRow(entry);
}

type FolderSnapshot = ReturnType<typeof useFilesSnapshot>;

function useFolderWorkspace(ports: FilesPorts, folderId: string | null, { snapshot, error }: FolderSnapshot) {
  const { files } = ports;
  const action = useFileAction();
  const view = useFilesView(files);
  const filtering = useFolderRows(ports, snapshot, folderId, view.preferences);
  const panelTrigger = useRef<HTMLElement | null>(null);
  const [editing, setEditing] = useState<'new' | Row>();
  const run = (work: () => Promise<string | void>) => void action.run(work);
  const close = () => {
    if (editing) setEditing(undefined);
    else run(() => view.update({ panel: 'hidden' }));
    panelTrigger.current?.focus();
  };
  const edit = (value: 'new' | Row | undefined, trigger: HTMLElement | null) => {
    panelTrigger.current = trigger;
    setEditing(value);
  };
  const drop = (event: DragEvent, id: string | null) => {
    if (!acceptFolderDrop(event) || action.busy) return;
    run(() => dropIntoFolder(event, files, id));
  };
  const panel = view.preferences.panel;
  const picker = !editing && folderId && panel !== 'hidden' ? panel : undefined;
  const layout = folderLayout(snapshot && directRows(snapshot, folderId).items, view.preferences.layout);
  const open = (folderId: string | null) => run(async () => { await files.run({ type: 'open', folderId }); });
  return { files, library: ports.library, layout, snapshot, error, filtering, view, action, run, close, drop, editing, edit, picker, open };
}

type Workspace = ReturnType<typeof useFolderWorkspace>;

function FolderHeader({ useTHook = useT, ui, state, trail, title, inside, upload }: {
  state: Workspace; trail: FileFolder[]; title: string; inside: boolean; upload: () => void;
} & { useTHook?: typeof useT; ui: FilesUi }) {
  const { IconButton } = ui;
  const t = useTHook();
  const { open, picker, action, edit, run, view } = state;
  return <header className="difm-folders-head">
    <Breadcrumbs trail={trail} open={open} />
    <div className="difm-folders-title">
      <h1 title={title}>{title}</h1>
      <div className="difm-folders-toolbar">
        {inside && <IconButton label={t('Add from Library/Media')} icon="add-line" aria-expanded={Boolean(picker)} onClick={(event) => {
          edit(undefined, event.currentTarget);
          run(() => view.update({ panel: picker ? 'hidden' : 'library' }));
        }} />}
        {inside && <IconButton label={t('Upload files')} icon="upload-2-line" disabled={action.busy} onClick={upload} />}
        <IconButton label={t('New folder')} icon="folder-add-line" disabled={action.busy} onClick={(event) => edit('new', event.currentTarget)} />
      </div>
    </div>
    <FolderFilters ui={ui} filtering={state.filtering} inside={inside}>
      <LayoutSwitch ui={ui} layout={state.layout} choose={(layout) => run(() => view.update({ layout }))} />
    </FolderFilters>
  </header>;
}

function EmptyFolder({ useTHook = useT, ui, searching, inside }: { searching: boolean; inside: boolean } & { useTHook?: typeof useT; ui: FilesUi }) {
  const { EmptyState } = ui;
  const t = useTHook();
  return <EmptyState title={t(searching ? 'No matches' : inside ? 'This folder is empty' : 'No folders yet')}
    hint={t(searching ? 'Try another search or label.' : inside ? 'Drop files here or add items from Library or Media.' : 'Create a folder to organize your items.')} />;
}

function focusRowButton(opener: HTMLButtonElement, row: string | null) {
  if (opener.isConnected) { opener.focus(); return; }
  const label = opener.getAttribute('aria-label');
  [...opener.ownerDocument.querySelectorAll<HTMLButtonElement>(`[data-row-index="${row}"] button`)]
    .find((button) => button.getAttribute('aria-label') === label)?.focus();
}

export function FolderResults({ useTHook = useT, useRenamesHook = useHeldRenames, ui, state, title, inside, reveal }: { state: Workspace; title: string; inside: boolean; reveal?: string } & { useTHook?: typeof useT; useRenamesHook?: typeof useHeldRenames; ui: FilesUi }) {
  const t = useTHook();
  const { filtering: { rows, globalSearch, searching, loading }, view: { preferences, update }, run, files, open, drop, edit } = state;
  const [card, setCard] = useState<CardRequest>();
  // Rows are virtual, so a half-typed name and a running save are held outside them.
  const renames = useRenamesHook();
  // A row that scrolled away and back has a new Edit button, so its place in the list is kept too.
  const openerRow = useRef<string | null>(null);
  const openCard = (next: CardRequest) => {
    openerRow.current = next.opener?.closest('[data-row-index]')?.getAttribute('data-row-index') ?? null;
    setCard(next);
  };
  const closeCard = () => {
    setCard((current) => current === card ? undefined : current);
    if (card?.opener) focusRowButton(card.opener, openerRow.current);
  };
  const cardActions = useMemo(() => cardFileActions(files.run), [files]);
  const error = state.error || state.filtering.error;
  if (error) return <p role="alert" className="difm-folders-message">{t(error)}</p>;
  if (loading) return <p className="difm-folders-message" role="status">{t(searching ? 'Searching…' : 'Loading folders…')}</p>;
  if (!rows.length) return <EmptyFolder ui={ui} searching={searching} inside={inside} />;
  const where = globalSearch ? (row: Row) => folderPath(state.snapshot?.folders ?? [], row.type === 'folder' ? row.folder.parentId : row.entry.folderId)
    .map(({ name }) => name).join(' / ') : undefined;
  return <>
    <FilesBrowser ui={ui} rows={rows} label={title} preferences={preferences} folderOnly={!inside && !searching}
    layout={state.layout} library={state.library}
    sort={(sort) => run(() => update({ sort, direction: preferences.sort === sort && preferences.direction === 'asc' ? 'desc' : 'asc' }))}
    reveal={reveal} where={where} open={(row) => {
      if (row.type === 'folder') open(row.folder.id);
      else run(async () => { await files.run({ type: 'open', key: row.entry.key, folderId: row.entry.folderId }); });
    }}
    manage={(row) => edit(row, document.activeElement as HTMLElement)} request={openCard} drop={drop}
    renameFor={(row) => card?.mode === 'edit' && row.type === 'item' && row.entry.key === card.file.key
      ? <InlineCardRename file={card.file} hold={renames(card.file.key)} rename={cardActions.rename} close={closeCard} t={t} IconButton={ui.IconButton} /> : null} />
    <CardDialog request={card} Dialog={ui.Dialog} t={t} close={closeCard} actions={{
      rename: cardActions.rename,
      trash: async (file) => { await cardActions.trash(file); run(async () => t('Moved {name} to Trash.', { name: file.name })); },
    }} />
  </>;
}

function FolderStatus({ ui, action, count }: { action: Workspace['action']; count: number } & { ui: FilesUi }) {
  const { useFormats } = ui;
  const { t, number } = useFormats();
  return <footer className="difm-folders-status">
    <span>{count === 1 ? t('1 item') : t('{count} items', { count: number(count) })}</span>
    {action.busy && <span role="status">{t('Working…')}</span>}
    {action.status && <span role="status">{t(action.status)}</span>}
    {action.error && <span role="alert">{t(action.error)}</span>}
  </footer>;
}

function WorkspacePanel({ ui, state, folderId }: { state: Workspace; folderId: string | null } & { ui: FilesUi }) {
  const { files, editing, picker, snapshot, close, run, action, view } = state;
  const shared = { files, run, busy: action.busy, close };
  if (editing === 'new') return <NewFolder ui={ui} {...shared} folderId={folderId} />;
  const managed = getManagedRow(editing, snapshot);
  if (managed) return <ManageRow ui={ui} {...shared} key={managed.id} row={managed} folders={snapshot?.folders ?? []} />;
  if (picker && folderId) return <ItemPicker ui={ui} {...shared} snapshot={snapshot} folderId={folderId} source={picker}
    select={(panel) => run(() => view.update({ panel }))} />;
  return null;
}

type FilesPageProps = { ui: FilesUi;
  ports: FilesPorts; folderId: string | null; reveal?: string;
};

export default function FilesPage({ useSnapshot = useFilesSnapshot, ...props }: FilesPageProps & { useSnapshot?: typeof useFilesSnapshot }) {
  const data = useSnapshot(props.ports);
  return <FolderPage useTHook={useT} useFolderWorkspaceHook={useFolderWorkspace} key={props.folderId ?? 'root'} {...props} data={data} />;
}

function FolderPage({ useTHook, useFolderWorkspaceHook, ui, ports, folderId, reveal, data }: FilesPageProps & { data: FolderSnapshot } & { useTHook: typeof useT; useFolderWorkspaceHook: typeof useFolderWorkspace }) {
  const { FileDropHint } = ui;
  const t = useTHook();
  const state = useFolderWorkspaceHook(ports, folderId, data);
  const upload = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const folders = state.snapshot?.folders ?? [];
  const trail = folderPath(folders, folderId);
  const current = trail.at(-1);
  const title = current?.name ?? t('Folders');
  // Breadcrumbs and Back reach every level, so the page keeps one list and no tree pane.
  // Historical rationale from the removed tree pane, which still holds for the one list:

  // At the root and in all-folder search, the list is the single folder index.

  // The list owns the open folder's immediate children.
  return <div className="difm-folders-layout" data-panel={Boolean(state.picker || state.editing)}>
    <section className="difm-folders-main" aria-label={title} onDragOver={(event) => {
      if (acceptFolderDrop(event) && event.dataTransfer.types.includes('Files')) setOver(true);
    }} onDragLeave={(event) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false);
    }} onDrop={(event) => { setOver(false); state.drop(event, folderId); }}>
      <FolderHeader ui={ui} state={state} title={title} trail={trail} inside={Boolean(current)} upload={() => upload.current?.click()} />
      {over && <div className="difm-folders-drop"><FileDropHint label={t(current ? 'Drop files to add them to this folder' : 'Drop files to import them to Library')} over={over} /></div>}
      <div className="difm-folders-list"><FolderResults ui={ui} state={state} title={title} inside={Boolean(current)} reveal={reveal} /></div>
      <FolderStatus ui={ui} action={state.action} count={state.filtering.rows.length} />
      {current && <input ref={upload} type="file" multiple hidden onChange={(event) => {
        const filesToUpload = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (filesToUpload.length) state.run(() => uploadToFolder(ports.files, filesToUpload, current.id));
      }} />}
    </section>
    <WorkspacePanel ui={ui} state={state} folderId={folderId} />
  </div>;
}
