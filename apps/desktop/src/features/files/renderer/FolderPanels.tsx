import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useMemo, useState, type ReactNode } from 'react';
import { Glyph, IconButton } from '../../../renderer/components/ShellChrome.tsx';
import type { FileFolder, FilesBridge, FilesSnapshot } from '../contracts/index.ts';
import { VirtualRows } from './FilesBrowser.tsx';
import { folderPath, itemRow, kindIcon, type Row } from './files-model.ts';
import { LabelsEditor } from './LabelsEditor.tsx';

type Run = (work: () => Promise<string | void>) => void;
type PanelProps = { title: string; close: () => void; children: ReactNode };
const panelId = 'difm-folders-side-panel';

function SidePanel({ title, close, children }: PanelProps) {
  const t = useT();
  return <aside className="difm-folders-panel" id={panelId} aria-label={title}
    onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
    <header><h2 title={title}>{title}</h2><IconButton icon="close-line" label={t('Close panel')} onClick={close} /></header>
    {children}
  </aside>;
}

export function ItemPicker({ files, folderId, snapshot, source, select, close, run, busy }: {
  files: FilesBridge; folderId: string; snapshot?: FilesSnapshot; source: 'library' | 'media';
  select: (source: 'library' | 'media') => void; close: () => void; run: Run; busy: boolean;
}) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const candidates = useMemo(() => {
    const entries = snapshot?.items ?? [];
    const existing = new Set(entries.filter((entry) => entry.folderId === folderId).map((entry) => entry.key));
    const matches = new Map<string, (typeof entries)[number]>();
    const term = query.toLowerCase().trim();
    for (const entry of entries) {
      if (existing.has(entry.key) || !entry.name.toLowerCase().includes(term)) continue;
      if (source === 'media' && !['image', 'video', 'audio'].includes(entry.preview)) continue;
      matches.set(entry.key, entry);
    }
    return [...matches.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(itemRow);
  }, [snapshot, folderId, query, source]);
  return <SidePanel title={t('Add from Library/Media')} close={close}>
    <TabBar ariaLabel={t('Item source')} tabs={[{ id: 'library', label: t('Library') }, { id: 'media', label: t('Media') }]}
      activeId={source} onChange={(id) => select(id as typeof source)} />
    <div className="difm-folders-panel-filter">
      <input type="search" aria-label={t('Search available items')} placeholder={t('Search available items')} value={query}
        onChange={(event) => setQuery(event.target.value)} />
    </div>
    {candidates.length ? <VirtualRows rows={candidates} label={t('Available items')}>{(row) => {
      if (row.type !== 'item') return null;
      const { entry } = row;
      return <label className="difm-folders-picker-row" title={entry.name}>
        <input type="checkbox" data-virtual-focus checked={checked.has(entry.key)} onChange={(event) => {
          const selected = event.target.checked;
          setChecked((previous) => {
            const next = new Set(previous);
            if (selected) next.add(entry.key);
            else next.delete(entry.key);
            return next;
          });
        }} />
        <Glyph name={kindIcon(entry.kind)} size={16} /><span>{entry.name}</span>
      </label>;
    }}</VirtualRows> : <p className="difm-folders-panel-empty">{t('No available items')}</p>}
    <footer><button className="difm-button is-primary" type="button" disabled={!checked.size || checked.size > 500 || busy} onClick={() => run(async () => {
      await files.request({ type: 'item-add', folderId, keys: [...checked] });
      setChecked(new Set());
      return t('Items added.');
    })}>{checked.size ? t('Add {count} selected', { count: checked.size }) : t('Add items')}</button></footer>
  </SidePanel>;
}

export function NewFolder({ files, folderId, close, run, busy }: {
  files: FilesBridge; folderId: string | null; close: () => void; run: Run; busy: boolean;
}) {
  const t = useT();
  const [name, setName] = useState('');
  return <SidePanel title={t('New folder')} close={close}>
    <div className="difm-folders-panel-body">
      <form onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          await files.request({ type: 'folder-create', name, parentId: folderId });
          close();
          return t('Folder created.');
        });
      }}>
        <label>{t('Folder name')}<input required autoFocus value={name} maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
        <button className="difm-button is-primary" type="submit" disabled={!name.trim() || busy}>{t('Create folder')}</button>
      </form>
    </div>
  </SidePanel>;
}

function MoveReference({ files, row, folders, busy, run, close }: {
  files: FilesBridge; row: Row; folders: FileFolder[]; busy: boolean; run: Run; close: () => void;
}) {
  const t = useT();
  const [destination, setDestination] = useState('');
  const current = row.type === 'folder' ? row.folder.parentId : row.entry.folderId;
  const eligible = useMemo(() => folders.filter((folder) => folder.id !== current &&
    (row.type === 'item' || !folderPath(folders, folder.id).some(({ id }) => id === row.folder.id))), [current, folders, row]);
  return <form onSubmit={(event) => {
    event.preventDefault();
    const folderId = destination === 'root' ? null : destination;
    run(async () => {
      if (row.type === 'folder') await files.request({ type: 'folder-move', id: row.folder.id, parentId: folderId });
      else await files.request({ type: 'move', keys: [row.entry.key], fromFolderId: row.entry.folderId, folderId });
      close();
      return t('Moved 1 item.');
    });
  }}>
    <label>{t('Destination folder')}<select value={destination} onChange={(event) => setDestination(event.target.value)}>
      <option value="">{t('Choose a folder')}</option>
      {row.type === 'folder' && current && <option value="root">{t('Folders')}</option>}
      {eligible.map(({ id }) => <option key={id} value={id}>{folderPath(folders, id).map(({ name }) => name).join(' / ')}</option>)}
    </select></label>
    <button type="submit" className="difm-button" disabled={!destination || busy}>{t('Move')}</button>
  </form>;
}

function FolderActions({ row, files, folders, busy, run, close }: {
  row: Row; files: FilesBridge; folders: FileFolder[]; busy: boolean; run: Run; close: () => void;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState(row.name);
  const folder = row.type === 'folder' ? row.folder : undefined;
  return <>
    {folder && <form onSubmit={(event) => {
      event.preventDefault();
      run(async () => { await files.request({ type: 'folder-rename', id: folder.id, name }); return t('Folder renamed.'); });
    }}>
      <label>{t('Folder name')}<input required value={name} maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
      <button type="submit" className="difm-button" disabled={!name.trim() || name.trim() === folder.name || busy}>{t('Rename')}</button>
    </form>}
    <MoveReference files={files} folders={folders} row={row} busy={busy} close={close} run={run} />
    {row.type === 'item' && row.entry.folderId && <button type="button" className="difm-button" disabled={busy} onClick={() => run(async () => {
      await files.request({ type: 'item-remove', keys: [row.entry.key], folderId: row.entry.folderId! });
      close();
      return t('Reference removed.');
    })}>{t('Remove from folder')}</button>}
    {folder && (confirm ? <div className="difm-folders-confirm" role="group" aria-label={t('Move to Trash')}>
      <p>{t('Move {name} to Trash? You can restore it from Trash.', { name: folder.name })}</p>
      <div>
        <button className="difm-button" type="button" onClick={() => setConfirm(false)}>{t('Cancel')}</button>
        <button className="difm-button is-danger" type="button" disabled={busy} onClick={() => run(async () => {
          await files.request({ type: 'folder-delete', ids: [folder.id] });
          close();
          return t('Folder moved to Trash.');
        })}>{t('Confirm move to Trash')}</button>
      </div>
    </div> : <button className="difm-button is-danger" type="button" disabled={busy} onClick={() => setConfirm(true)}>{t('Move to Trash')}</button>)}
  </>;
}

export function ManageRow({ row, files, folders, busy, run, close }: {
  row: Row; files: FilesBridge; folders: FileFolder[]; busy: boolean; run: Run; close: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState('labels');
  return <SidePanel title={row.name} close={close}>
    <TabBar ariaLabel={t('Folder and item details')} tabs={[{ id: 'labels', label: t('Labels') }, { id: 'actions', label: t('Actions') }]}
      activeId={tab} onChange={setTab} />
    <div className="difm-folders-panel-body" role="tabpanel" aria-label={t(tab === 'labels' ? 'Labels' : 'Actions')}>
      {tab === 'labels' ? <LabelsEditor tags={row.tags} target={row.type === 'folder' ? { folderId: row.folder.id } : { key: row.entry.key }}
        busy={busy} files={files} run={run} /> : <FolderActions row={row} folders={folders} files={files} busy={busy} run={run} close={close} />}
    </div>
  </SidePanel>;
}
