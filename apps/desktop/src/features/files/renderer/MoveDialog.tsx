import { useT } from '@jini-ai/ui';
import { useMemo, useState, type CSSProperties } from 'react';
import type { FileFolder } from '../contracts/index.ts';
import { DialogForm, WorkspaceDialog } from '../../../renderer/components/WorkspaceDialog.tsx';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import { folderOf, isFolderRow, movableTargets } from './files-model.ts';

/** Folders in tree order with their depth. */
function flatten(folders: readonly FileFolder[], parent: string | null = null, depth = 0): { folder: FileFolder; depth: number }[] {
  return folders.filter((folder) => folder.parentId === parent).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((folder) => [{ folder, depth }, ...flatten(folders, folder.id, depth + 1)]);
}

/** The keyboard way to move: pick a folder from the whole tree. */
export function MoveDialog({ ids, folders, current, onMove, onClose }: {
  ids: string[]; folders: readonly FileFolder[]; current: string | null;
  onMove: (folder: string | null) => void; onClose: () => void;
}) {
  const t = useT();
  const moving = useMemo(() => new Set(ids.filter(isFolderRow).map(folderOf)), [ids]);
  const options = useMemo(() => {
    const allowed = new Set(movableTargets(folders, moving).map((folder) => folder.id));
    return flatten(folders).filter(({ folder }) => allowed.has(folder.id));
  }, [folders, moving]);
  const [target, setTarget] = useState<string>(current ?? 'root');
  const title = ids.length === 1 ? t('Move 1 item') : t('Move {count} items', { count: ids.length });
  return <WorkspaceDialog title={title} size="small" onClose={onClose}>
    <DialogForm onSubmit={(event) => { event.preventDefault(); onMove(target === 'root' ? null : target); }} actions={<>
      <button type="button" className="difm-button" onClick={onClose}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary">{t('Move')}</button>
    </>}>
      <fieldset className="difm-files-move">
        <legend>{t('Destination folder')}</legend>
        {[{ id: 'root', name: t('Files (top level)'), depth: 0, color: undefined as string | undefined }, ...options.map(({ folder, depth }) => ({ id: folder.id, name: folder.name, depth: depth + 1, color: folder.color }))]
          .map((option) => <label key={option.id} style={{ '--depth': option.depth } as CSSProperties}>
            <input type="radio" name="files-move-target" value={option.id} checked={target === option.id} onChange={() => setTarget(option.id)} />
            <span className="difm-files-glyph" data-color={option.color}><Glyph name={option.id === 'root' ? 'hard-drive-2-line' : 'folder-3-fill'} size={16} /></span>
            <span>{option.name}</span>
          </label>)}
      </fieldset>
    </DialogForm>
  </WorkspaceDialog>;
}
