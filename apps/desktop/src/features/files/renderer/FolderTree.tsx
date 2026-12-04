import { useT } from '@jini-ai/ui';
import { useMemo } from 'react';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import type { FileFolder } from '../contracts/index.ts';
import { VirtualRows } from './FilesBrowser.tsx';
import { acceptFolderDrop } from './folder-drag.ts';

type Props = { folders: readonly FileFolder[]; current: string | null; open: (id: string | null) => void; drop: (event: React.DragEvent, id: string | null) => void };

export function FolderTree({ folders, current, open, drop }: Props) {
  const t = useT();
  const tree = useMemo(() => {
    const groups = new Map<string | null, FileFolder[]>();
    for (const folder of folders) {
      const siblings = groups.get(folder.parentId) ?? [];
      siblings.push(folder);
      groups.set(folder.parentId, siblings);
    }
    const flatten = (parent: string | null, depth: number): { id: string; name: string; depth: number }[] =>
      (groups.get(parent) ?? []).flatMap(({ id, name }) => [{ id, name, depth }, ...flatten(id, depth + 1)]);
    return flatten(null, 0);
  }, [folders]);
  const treeButton = (id: string | null, name: string, depth: number) => <button type="button" aria-current={current === id ? 'location' : undefined}
    className="difm-folders-tree-link" data-virtual-focus style={{ '--depth': Math.min(5, depth), paddingInlineStart: `${8 + Math.min(5, depth) * 12}px` } as React.CSSProperties}
    onClick={() => open(id)} onDragOver={(event) => acceptFolderDrop(event, id)} onDrop={(event) => drop(event, id)} title={name}>
    <Glyph name={current === id ? 'folder-open-line' : 'folder-3-line'} size={16} /><span>{name}</span>
  </button>;
  return <nav className="difm-folders-tree" aria-label={t('Folder tree')}>
    {treeButton(null, t('Folders'), 0)}
    <VirtualRows rows={tree} rowHeight={32} label={t('Subfolders')}>
      {({ id, name, depth }) => treeButton(id, name, depth + 1)}
    </VirtualRows>
  </nav>;
}
