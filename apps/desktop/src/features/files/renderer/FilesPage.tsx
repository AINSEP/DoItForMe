import { FileDropHint } from '../../../renderer/components/FileDrop.tsx';
import { useT } from '@jini-ai/ui';
import { useMemo, useRef, useState, type DragEvent } from 'react';
import { Glyph, IconButton } from '../../../renderer/components/ShellChrome.tsx';
import { useFormats } from '../../../renderer/i18n/index.ts';
import { EmptyState } from '../../../renderer/pages/PageLayout.tsx';
import type { FolderTreePreferences } from '../../../contracts/file-layout.ts';
import type { FileFolder, FilesSnapshot, FilesView } from '../contracts/index.ts';
import { FilesBrowser } from './FilesBrowser.tsx';
import { FolderTree } from './FolderTree.tsx';
import { useFolderTreeResize } from './FolderTreeResize.tsx';
import { ItemPicker, ManageRow, NewFolder } from './FolderPanels.tsx';
import { acceptFolderDrop, dropIntoFolder, uploadToFolder } from './folder-drag.ts';
import { directRows, folderPath, folderRow, itemRow, sortRows, type Row } from './files-model.ts';
import { useFileAction, useFilesSnapshot, type FilesPorts } from './use-files.ts';
import { useFilesView, useFolderSearch } from './use-files-page.ts';
import './files.css';

function Breadcrumbs({ trail, open }: { trail: FileFolder[]; open: (folder: string | null) => void }) {
  const t = useT();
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
  const { locale } = useFormats();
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

function FolderFilters({ filtering, inside }: { filtering: ReturnType<typeof useFolderRows>; inside: boolean }) {
  const t = useT();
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
  </div>;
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
  const open = (folderId: string | null) => run(async () => { await files.request({ type: 'open', folderId }); });
  return { files, snapshot, error, filtering, view, action, run, close, drop, editing, edit, picker, open };
}

type Workspace = ReturnType<typeof useFolderWorkspace>;

function FolderHeader({ state, trail, title, inside, upload }: {
  state: Workspace; trail: FileFolder[]; title: string; inside: boolean; upload: () => void;
}) {
  const t = useT();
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
    <FolderFilters filtering={state.filtering} inside={inside} />
  </header>;
}

function EmptyFolder({ searching, inside }: { searching: boolean; inside: boolean }) {
  const t = useT();
  return <EmptyState title={t(searching ? 'No matches' : inside ? 'This folder is empty' : 'No folders yet')}
    hint={t(searching ? 'Try another search or label.' : inside ? 'Drop files here or add items from Library or Media.' : 'Create a folder to organize your items.')} />;
}

function FolderResults({ state, title, inside, reveal }: { state: Workspace; title: string; inside: boolean; reveal?: string }) {
  const t = useT();
  const { filtering: { rows, globalSearch, searching, loading }, view: { preferences, update }, run, files, open, drop, edit } = state;
  const error = state.error || state.filtering.error;
  if (error) return <p role="alert" className="difm-folders-message">{t(error)}</p>;
  if (loading) return <p className="difm-folders-message" role="status">{t(searching ? 'Searching…' : 'Loading folders…')}</p>;
  if (!rows.length) return <EmptyFolder searching={searching} inside={inside} />;
  const where = globalSearch ? (row: Row) => folderPath(state.snapshot?.folders ?? [], row.type === 'folder' ? row.folder.parentId : row.entry.folderId)
    .map(({ name }) => name).join(' / ') : undefined;
  return <FilesBrowser rows={rows} label={title} preferences={preferences} folderOnly={!inside && !searching}
    sort={(sort) => run(() => update({ sort, direction: preferences.sort === sort && preferences.direction === 'asc' ? 'desc' : 'asc' }))}
    reveal={reveal} where={where} open={(row) => {
      if (row.type === 'folder') open(row.folder.id);
      else run(async () => { await files.request({ type: 'open', key: row.entry.key, folderId: row.entry.folderId }); });
    }}
    manage={(row) => edit(row, document.activeElement as HTMLElement)} drop={drop} />;
}

function FolderStatus({ action, count }: { action: Workspace['action']; count: number }) {
  const { t, number } = useFormats();
  return <footer className="difm-folders-status">
    <span>{count === 1 ? t('1 item') : t('{count} items', { count: number(count) })}</span>
    {action.busy && <span role="status">{t('Working…')}</span>}
    {action.status && <span role="status">{t(action.status)}</span>}
    {action.error && <span role="alert">{t(action.error)}</span>}
  </footer>;
}

function WorkspacePanel({ state, folderId }: { state: Workspace; folderId: string | null }) {
  const { files, editing, picker, snapshot, close, run, action, view } = state;
  const shared = { files, run, busy: action.busy, close };
  if (editing === 'new') return <NewFolder {...shared} folderId={folderId} />;
  const managed = getManagedRow(editing, snapshot);
  if (managed) return <ManageRow {...shared} key={managed.id} row={managed} folders={snapshot?.folders ?? []} />;
  if (picker && folderId) return <ItemPicker {...shared} snapshot={snapshot} folderId={folderId} source={picker}
    select={(panel) => run(() => view.update({ panel }))} />;
  return null;
}

type FilesPageProps = {
  ports: FilesPorts; folderId: string | null; reveal?: string; tree: FolderTreePreferences;
};

export default function FilesPage(props: FilesPageProps) {
  const data = useFilesSnapshot(props.ports);
  return <FolderPage key={props.folderId ?? 'root'} {...props} data={data} />;
}

function FolderPage({ ports, folderId, reveal, tree, data }: FilesPageProps & { data: FolderSnapshot }) {
  const t = useT();
  const state = useFolderWorkspace(ports, folderId, data);
  const upload = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const folders = state.snapshot?.folders ?? [];
  const trail = folderPath(folders, folderId);
  const current = trail.at(-1);
  const title = current?.name ?? t('Folders');
  const { handle, style } = useFolderTreeResize(tree);
  // At the root and in all-folder search, the list is the single folder index.
  const showTree = Boolean(current) && !state.filtering.globalSearch;
  return <div className="difm-folders-layout" data-tree={showTree} data-panel={Boolean(state.picker || state.editing)} style={style}>
    {showTree && <><FolderTree folders={folders} current={folderId} open={state.open} drop={state.drop} />{handle}</>}
    <section className="difm-folders-main" aria-label={title} onDragOver={(event) => {
      if (acceptFolderDrop(event) && event.dataTransfer.types.includes('Files')) setOver(true);
    }} onDragLeave={(event) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false);
    }} onDrop={(event) => { setOver(false); state.drop(event, folderId); }}>
      <FolderHeader state={state} title={title} trail={trail} inside={Boolean(current)} upload={() => upload.current?.click()} />
      <FileDropHint label={t(current ? 'Drop files to add them to this folder' : 'Drop files to import them to Library')} over={over} />
      <div className="difm-folders-list"><FolderResults state={state} title={title} inside={Boolean(current)} reveal={reveal} /></div>
      <FolderStatus action={state.action} count={state.filtering.rows.length} />
      {current && <input ref={upload} type="file" multiple hidden onChange={(event) => {
        const filesToUpload = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (filesToUpload.length) state.run(() => uploadToFolder(ports.files, filesToUpload, current.id));
      }} />}
    </section>
    <WorkspacePanel state={state} folderId={folderId} />
  </div>;
}
