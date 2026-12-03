import { useT } from '@jini-ai/ui';
import { useMemo, useState, type CSSProperties, type MouseEvent } from 'react';
import type { FileFolder } from '../contracts/index.ts';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import { useFolderDrop } from './files-dnd.tsx';
import { folderPath, folderRowId } from './files-model.ts';

type TreeProps = {
  folders: readonly FileFolder[]; current: string | null; all: boolean;
  go: (folder: string | null) => void; showAll: () => void; menu: (event: MouseEvent, rowId: string) => void;
};

/** Ancestors of the current folder open by themselves; the owner can still close them. */
function useExpanded(folders: readonly FileFolder[], current: string | null) {
  const [state, setState] = useState<{ open: ReadonlySet<string>; closed: ReadonlySet<string> }>({ open: new Set(), closed: new Set() });
  const ancestors = useMemo(() => new Set(folderPath(folders, current).slice(0, -1).map((folder) => folder.id)), [folders, current]);
  const isOpen = (id: string) => !state.closed.has(id) && (state.open.has(id) || ancestors.has(id));
  const toggle = (id: string) => {
    const open = new Set(state.open);
    const closed = new Set(state.closed);
    if (isOpen(id)) { open.delete(id); closed.add(id); } else { open.add(id); closed.delete(id); }
    setState({ open, closed });
  };
  return { isOpen, toggle };
}

function TreeButton({ dropKey, folder, active, onClick, onContextMenu, icon, color, label }: {
  dropKey: string; folder: string | null | undefined; active: boolean; onClick: () => void; onContextMenu?: (event: MouseEvent) => void;
  icon: string; color?: string; label: string;
}) {
  const drop = useFolderDrop(dropKey, folder);
  return <button ref={drop.setNodeRef} type="button" className="difm-files-tree-button" aria-current={active ? 'location' : undefined}
    data-over={drop.over || undefined} data-drop-folder={folder === undefined ? undefined : folder ?? 'root'} onClick={onClick} onContextMenu={onContextMenu}>
    <span className="difm-files-glyph" data-color={color}><Glyph name={icon} size={16} /></span><span>{label}</span>
  </button>;
}

function Branch({ parent, depth, props, expanded }: { parent: string | null; depth: number; props: TreeProps; expanded: ReturnType<typeof useExpanded> }) {
  const t = useT();
  const children = props.folders.filter((folder) => folder.parentId === parent).sort((a, b) => a.name.localeCompare(b.name));
  if (!children.length) return null;
  return <ul role={depth ? 'group' : undefined}>{children.map((folder) => {
    const nested = props.folders.some((child) => child.parentId === folder.id);
    const open = expanded.isOpen(folder.id);
    return <li key={folder.id} style={{ '--depth': depth } as CSSProperties}>
      <div className="difm-files-tree-row">
        {nested ? <button type="button" className="difm-files-tree-toggle" aria-expanded={open}
          aria-label={open ? t('Collapse {name}', { name: folder.name }) : t('Expand {name}', { name: folder.name })}
          title={open ? t('Collapse') : t('Expand')} onClick={() => expanded.toggle(folder.id)}>
          <Glyph name={open ? 'arrow-down-s-line' : 'arrow-right-s-line'} size={14} />
        </button> : <span className="difm-files-tree-toggle" aria-hidden="true" />}
        <TreeButton dropKey={`tree:${folder.id}`} folder={folder.id} active={!props.all && props.current === folder.id} label={folder.name}
          icon="folder-3-fill" color={folder.color} onClick={() => props.go(folder.id)} onContextMenu={(event) => props.menu(event, folderRowId(folder.id))} />
      </div>
      {nested && open && <Branch parent={folder.id} depth={depth + 1} props={props} expanded={expanded} />}
    </li>;
  })}</ul>;
}

/** The sidebar: All files, the top level, then nested folders. Every folder is a drop target. */
export function FolderTree(props: TreeProps) {
  const t = useT();
  const expanded = useExpanded(props.folders, props.current);
  return <nav className="difm-files-tree" aria-label={t('Folders')}>
    <ul>
      <li><TreeButton dropKey="tree:all" folder={undefined} active={props.all} label={t('All files')} icon="apps-line" onClick={props.showAll} /></li>
      <li><TreeButton dropKey="tree:root" folder={null} active={!props.all && props.current === null} label={t('Files')} icon="hard-drive-2-line" onClick={() => props.go(null)} /></li>
    </ul>
    <Branch parent={null} depth={0} props={props} expanded={expanded} />
  </nav>;
}
