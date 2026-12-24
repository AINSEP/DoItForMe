import { useEffect, useState, type ComponentType, type FormEventHandler, type ReactNode } from 'react';
import type { useT } from '@jini-ai/ui';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { FileFolder } from '@difm/contracts/files';
import { operationError } from '@difm/contracts';
import { FolderPicker } from './files/FolderPicker.js';
import { folderPath } from './files/files-model.js';

export type AddFolderUi = {
  useT: typeof useT;
  folders: () => Promise<readonly FileFolder[]>;
  DialogForm: ComponentType<{ onSubmit: FormEventHandler<HTMLFormElement>; actions: ReactNode; children: ReactNode }>;
  WorkspaceDialog: ComponentType<{ title: string; size: 'small'; onClose: () => void; children: ReactNode }>;
};

// English only: the translator shows an untranslated key as its English copy.
const copy = { add: 'Add folder', none: 'No folders yet.', open: 'Open Folders' };

/** The exact slash path `files.list` accepts, so the assistant can open what the chip names. */
export function folderReference(folders: readonly FileFolder[], id: string) {
  return folderPath(folders, id).map(({ name }) => name).join('/');
}

function useLoadedFolders(read: AddFolderUi['folders']) {
  const [loaded, setLoaded] = useState<{ folders?: readonly FileFolder[]; error?: string }>();
  useEffect(() => {
    let live = true;
    void read().then((folders) => { if (live) setLoaded({ folders }); },
      (error: unknown) => { if (live) setLoaded({ error: operationError({ error, fallback: 'The operation could not finish.' }) }); });
    return () => { live = false; };
  }, [read]);
  return loaded;
}

function AddFolderDialog({ ui, onPick, close, useFolders = useLoadedFolders }: {
  ui: AddFolderUi; onPick: (path: string) => void; close: () => void; useFolders?: typeof useLoadedFolders;
}) {
  const t = ui.useT();
  const [chosen, setChosen] = useState('');
  const loaded = useFolders(ui.folders);
  const folders = loaded?.folders;
  return <ui.WorkspaceDialog title={t(copy.add)} size="small" onClose={close}>
    <ui.DialogForm onSubmit={(event) => {
      event.preventDefault();
      if (!folders || !chosen) return;
      onPick(folderReference(folders, chosen));
      close();
    }} actions={<>
      <button type="button" className="difm-button" onClick={close}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary" disabled={!chosen}>{t(copy.add)}</button>
    </>}>
      {loaded?.error && <p role="alert">{t(loaded.error)}</p>}
      {folders && !folders.length && <p role="status">{t(copy.none)} <a href="#/folders" onClick={close}>{t(copy.open)}</a></p>}
      {!!folders?.length && <FolderPicker folders={folders} value={chosen} onChange={setChosen} label={t('Folder')} t={t} />}
    </ui.DialogForm>
  </ui.WorkspaceDialog>;
}

/** The composer's "Add folder": picks one of the app's folders and hands its path to the message. */
export function AddFolderButton({ ui, onPick, disabled }: { ui: AddFolderUi; onPick: (path: string) => void; disabled?: boolean }) {
  const t = ui.useT();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="jini-composer-attach difm-composer-folder" title={t(copy.add)} aria-label={t(copy.add)}
      disabled={disabled} onClick={() => setOpen(true)}><Glyph name="folder-add-line" size={16} /></button>
    {open && <AddFolderDialog ui={ui} onPick={onPick} close={() => setOpen(false)} />}
  </>;
}
