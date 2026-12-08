import { useT } from '@jini-ai/ui';
import { useMemo } from 'react';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { FileFolder } from '@difm/contracts/files';
import { VirtualRows } from './FilesBrowser.js';
import { acceptFolderDrop } from './folder-drag.js';

export const folderTreeId = 'difm-folder-tree';

type Props = { folders: readonly FileFolder[]; current: string | null; open: (id: string | null) => void; drop: (event: React.DragEvent, id: string | null) => void };

export function FolderTree({ useTHook = useT, folders, current, open, drop }: Props & { useTHook?: typeof useT }) {
  const t = useTHook();
  const tree = useMemo(() => {
    const groups = new Map<string | null, FileFolder[]>();
    for (const folder of folders) {
      const siblings = groups.get(folder.parentId) ?? [];
      siblings.push(folder);
      groups.set(folder.parentId, siblings);
    }
    const rows: { id: string; name: string; depth: number }[] = [];
    const walk = (parent: string | null, depth: number) => {
      if (parent === current) return; // The list owns the open folder's immediate children.
      for (const { id, name } of groups.get(parent) ?? []) {
        rows.push({ id, name, depth });
        walk(id, depth + 1);
      }
    };
    walk(null, 1);
    return rows;
  }, [folders, current]);
  const treeButton = (id: string | null, name: string, depth: number) => <button type="button" aria-current={current === id ? 'location' : undefined}
    className="difm-folders-tree-link" data-virtual-focus style={{ '--depth': Math.min(4, depth) } as React.CSSProperties}
    onClick={() => open(id)} onDragOver={(event) => acceptFolderDrop(event)} onDrop={(event) => drop(event, id)} title={name}>
    <Glyph name={current === id ? 'folder-open-line' : 'folder-3-line'} size={16} /><span>{name}</span>
  </button>;
  return <nav className="difm-folders-tree" id={folderTreeId} data-folder-tree aria-label={t('Folder tree')}>
    {treeButton(null, t('Folders'), 0)}
    <VirtualRows rows={tree} rowHeight={32} label={t('Subfolders')} reveal={current ?? undefined}>
      {({ id, name, depth }) => treeButton(id, name, depth)}
    </VirtualRows>
  </nav>;
}
