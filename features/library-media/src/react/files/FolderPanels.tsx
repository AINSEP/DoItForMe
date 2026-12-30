import type { FilesUi } from './ui.js';
import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useMemo, useState, type ReactNode } from 'react';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { FileFolder, FilesSnapshot } from '@difm/contracts/files';
import type { FilesActions } from './use-files.js';
import { VirtualRows } from './FilesBrowser.js';
import { useHeldRenames } from './held-renames.js';
import { folderPath, itemRow, kindIcon, type Row } from './files-model.js';
import { LabelsEditor } from './LabelsEditor.js';
import { FolderPicker } from './FolderPicker.js';

type Run = (work: () => Promise<string | void>) => void;
type PanelProps = { title: string; close: () => void; children: ReactNode };
const panelId = 'difm-folders-side-panel';

function SidePanel({ useTHook = useT, ui, title, close, children }: PanelProps & { useTHook?: typeof useT; ui: FilesUi }) {
  const { IconButton } = ui;
  const t = useTHook();
  return <aside className="difm-folders-panel" id={panelId} aria-label={title}
    onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
    <header><h2 title={title}>{title}</h2><IconButton icon="close-line" label={t('Close panel')} onClick={close} /></header>
    {children}
  </aside>;
}

export function ItemPicker({ useTHook = useT, ui, files, folderId, snapshot, source, select, close, run, busy }: {
  files: FilesActions; folderId: string; snapshot?: FilesSnapshot; source: 'library' | 'media';
  select: (source: 'library' | 'media') => void; close: () => void; run: Run; busy: boolean;
} & { useTHook?: typeof useT; ui: FilesUi }) {
  const t = useTHook();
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
  return <SidePanel ui={ui} title={t('Add from Library/Media')} close={close}>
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
      await files.run({ type: 'item-add', folderId, keys: [...checked] });
      setChecked(new Set());
      return t('Items added.');
    })}>{checked.size ? t('Add {count} selected', { count: checked.size }) : t('Add items')}</button></footer>
  </SidePanel>;
}

export function NewFolder({ useTHook = useT, ui, files, folderId, close, run, busy }: {
  files: FilesActions; folderId: string | null; close: () => void; run: Run; busy: boolean;
} & { useTHook?: typeof useT; ui: FilesUi }) {
  const t = useTHook();
  const [name, setName] = useState('');
  return <SidePanel ui={ui} title={t('New folder')} close={close}>
    <div className="difm-folders-panel-body">
      <form onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          await files.run({ type: 'folder-create', name, parentId: folderId });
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

function MoveReference({ useTHook = useT, ui, files, row, folders, busy, run, close }: {
  files: FilesActions; row: Row; folders: FileFolder[]; busy: boolean; run: Run; close: () => void;
} & { useTHook?: typeof useT; ui: FilesUi }) {
  const t = useTHook();
  const [destination, setDestination] = useState('');
  const current = row.type === 'folder' ? row.folder.parentId : row.entry.folderId;
  const eligible = useMemo(() => new Set(folders.filter((folder) => folder.id !== current &&
    (row.type === 'item' || !folderPath(folders, folder.id).some(({ id }) => id === row.folder.id))).map(({ id }) => id)), [current, folders, row]);
  return <form onSubmit={(event) => {
    event.preventDefault();
    const folderId = destination === 'root' ? null : destination;
    run(async () => {
      if (row.type === 'folder') await files.run({ type: 'folder-move', id: row.folder.id, parentId: folderId });
      else await files.run({ type: 'move', keys: [row.entry.key], fromFolderId: row.entry.folderId, folderId });
      close();
      return t('Moved 1 item.');
    });
  }}>
    <FolderPicker label={t('Destination folder')} t={t} folders={folders} exclude={(folder) => !eligible.has(folder.id)} value={destination} onChange={setDestination}
      placeholder={t('Choose a folder')} choices={row.type === 'folder' && current ? [{ id: 'root', label: t('Folders') }] : []}
      disabled={busy} create={(name) => files.run({ type: 'folder-create', name })} />
    <button type="submit" className="difm-button" disabled={!destination || busy}>{t('Move')}</button>
  </form>;
}

function FolderName({ folder, t, files, busy, run, useRenamesHook = useHeldRenames }: {
  useRenamesHook?: typeof useHeldRenames;
  folder: FileFolder; t: ReturnType<typeof useT>; files: FilesActions; busy: boolean; run: Run;
}) {
  const typed = useRenamesHook()(`folder:${folder.id}`);
  const name = typed.draft.name ?? folder.name;
  return <form onSubmit={(event) => {
    event.preventDefault();
    run(async () => { await files.run({ type: 'folder-rename', id: folder.id, name }); typed.drop(); return t('Folder renamed.'); });
  }}>
    <label>{t('Folder name')}<input required value={name} maxLength={120} onChange={(event) => typed.change({ name: event.target.value })} /></label>
    <button type="submit" className="difm-button" disabled={!name.trim() || name.trim() === folder.name || busy}>{t('Rename')}</button>
  </form>;
}

function FolderActions({ useTHook = useT, ui, row, files, folders, busy, run, close }: {
  row: Row; files: FilesActions; folders: FileFolder[]; busy: boolean; run: Run; close: () => void;
} & { useTHook?: typeof useT; ui: FilesUi }) {
  const t = useTHook();
  const [confirm, setConfirm] = useState(false);
  const folder = row.type === 'folder' ? row.folder : undefined;
  return <>
    {folder && <FolderName folder={folder} t={t} files={files} busy={busy} run={run} />}
    <MoveReference ui={ui} files={files} folders={folders} row={row} busy={busy} close={close} run={run} />
    {row.type === 'item' && row.entry.folderId && <button type="button" className="difm-button" disabled={busy} onClick={() => run(async () => {
      await files.run({ type: 'item-remove', keys: [row.entry.key], folderId: row.entry.folderId! });
      close();
      return t('Reference removed.');
    })}>{t('Remove from folder')}</button>}
    {folder && (confirm ? <div className="difm-folders-confirm" role="group" aria-label={t('Move to Trash')}>
      <p>{t('Move {name} to Trash? You can restore it from Trash.', { name: folder.name })}</p>
      <div>
        <button className="difm-button" type="button" onClick={() => setConfirm(false)}>{t('Cancel')}</button>
        <button className="difm-button is-danger" type="button" disabled={busy} onClick={() => run(async () => {
          await files.run({ type: 'folder-delete', ids: [folder.id] });
          close();
          return t('Folder moved to Trash.');
        })}>{t('Confirm move to Trash')}</button>
      </div>
    </div> : <button className="difm-button is-danger" type="button" disabled={busy} onClick={() => setConfirm(true)}>{t('Move to Trash')}</button>)}
  </>;
}

export function ManageRow({ useTHook = useT, useRenamesHook = useHeldRenames, ui, row, files, folders, busy, run, close }: {
  row: Row; files: FilesActions; folders: FileFolder[]; busy: boolean; run: Run; close: () => void;
} & { useTHook?: typeof useT; useRenamesHook?: typeof useHeldRenames; ui: FilesUi }) {
  const t = useTHook();
  const [tab, setTab] = useState('labels');
  const renames = useRenamesHook();
  // Closing the panel gives up a typed folder name; opening another item keeps it.
  const dismiss = () => { if (row.type === 'folder') renames(`folder:${row.folder.id}`).drop(); close(); };
  return <SidePanel ui={ui} title={row.name} close={dismiss}>
    <TabBar ariaLabel={t('Folder and item details')} tabs={[{ id: 'labels', label: t('Labels') }, { id: 'actions', label: t('Actions') }]}
      activeId={tab} onChange={setTab} />
    <div className="difm-folders-panel-body" role="tabpanel" aria-label={t(tab === 'labels' ? 'Labels' : 'Actions')}>
      {tab === 'labels' ? <LabelsEditor ui={ui} tags={row.tags} target={row.type === 'folder' ? { folderId: row.folder.id } : { key: row.entry.key }}
        busy={busy} files={files} run={run} /> : <FolderActions ui={ui} row={row} folders={folders} files={files} busy={busy} run={run} close={close} />}
    </div>
  </SidePanel>;
}
