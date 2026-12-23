import { useId, useState, type ComponentPropsWithRef, type ComponentType, type ReactNode } from 'react';
import type { FileEntry } from '@difm/contracts/files';
import { splitFileName } from '../../core/file-name.js';
import { catalogFileActionFailure } from '../../core/catalog.js';
import type { FilesActions } from './use-files.js';
import './card-actions.css';

type Translate = (key: string, values?: Record<string, string | number>) => string;
export type IconButtonPort = ComponentType<Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & { label: string; icon: string }>;
export type FileDialogPort = ComponentType<{
  title: string; size?: 'small' | 'medium' | 'large'; pending?: boolean; onClose: () => void; children: ReactNode;
  alert?: boolean; descriptionId?: string;
}>;

/** One file as a card or row offers it: Library items keep their extension when renamed. */
export type CardFile = { key: string; name: string; keepExtension: boolean; canRename: boolean; canDelete: boolean };
export type CardFileActions = {
  rename: (file: CardFile, name: string) => Promise<void>;
  trash: (file: CardFile) => Promise<void>;
};
export type CardRequest = { mode: 'edit' | 'trash'; file: CardFile; opener?: HTMLButtonElement };

export const cardFile = (entry: FileEntry): CardFile => ({
  key: entry.key, name: entry.name, keepExtension: entry.type === 'library', canRename: entry.can.rename, canDelete: entry.can.delete,
});

/** Card actions go through the same files commands the AI uses (files.rename, files.delete). */
export function cardFileActions(run: FilesActions['run']): CardFileActions {
  return {
    rename: async (file, name) => { await run({ type: 'rename', key: file.key, name }); },
    trash: async (file) => {
      const result = await run({ type: 'delete', keys: [file.key] });
      if (result.failed.length) throw new Error(result.failed[0]?.message);
    },
  };
}

/** Edit and Trash icons that show on hover, on keyboard focus, and always on touch screens. */
export function CardActionButtons({ file, IconButton, t, request }: {
  file: CardFile; IconButton: IconButtonPort; t: Translate; request: (request: CardRequest) => void;
}) {
  if (!file.canRename && !file.canDelete) return null;
  return <span className="difm-card-actions">
    {file.canRename && <IconButton icon="pencil-line" label={t('Edit {name}', { name: file.name })}
      onClick={(event) => { event.stopPropagation(); request({ mode: 'edit', file, opener: event.currentTarget }); }} />}
    {file.canDelete && <IconButton icon="delete-bin-line" className="difm-icon-button is-danger" aria-haspopup="dialog"
      label={t('Move {name} to Trash', { name: file.name })}
      onClick={(event) => { event.stopPropagation(); request({ mode: 'trash', file }); }} />}
  </span>;
}

function useDialogWork({ close, t }: { close: () => void; t: Translate }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => {
    if (pending) return;
    setPending(true);
    setError('');
    try { await work(); close(); }
    catch (cause) { setError(catalogFileActionFailure(cause, t('The action could not be completed.'))); }
    finally { setPending(false); }
  };
  return { pending, error, run };
}

type DialogProps = {
  file: CardFile; actions: CardFileActions; Dialog: FileDialogPort; close: () => void; t: Translate;
  useDialogWorkHook?: typeof useDialogWork;
};

function TrashDialog({ file, actions, Dialog, close, t, useDialogWorkHook = useDialogWork }: DialogProps) {
  const description = useId();
  const work = useDialogWorkHook({ close, t });
  return <Dialog title={t('Move to Trash?')} size="small" alert descriptionId={description} pending={work.pending} onClose={close}>
    <form className="difm-dialog-layout" onSubmit={(event) => { event.preventDefault(); void work.run(() => actions.trash(file)); }}>
      <div className="difm-dialog-body">
        <div id={description} className="difm-confirm-description">
          <p>{t('Are you sure you want to delete {name}?', { name: file.name })}</p>
          <p>{t('You can restore it from Trash.')}</p>
        </div>
        {work.error && <p role="alert">{work.error}</p>}
      </div>
      <footer className="difm-dialog-footer">
        <button type="button" className="difm-button" data-jini-autofocus="" disabled={work.pending} onClick={close}>{t('Cancel')}</button>
        <button type="submit" className="difm-button is-danger" disabled={work.pending}>{t('Delete')}</button>
      </footer>
    </form>
  </Dialog>;
}

export function InlineCardRename({ file, rename, close, t, IconButton, useDialogWorkHook = useDialogWork }: {
  file: CardFile; rename: CardFileActions['rename']; close: () => void; t: Translate; IconButton: IconButtonPort;
  useDialogWorkHook?: typeof useDialogWork;
}) {
  const parts = file.keepExtension ? splitFileName(file.name) : { base: file.name, extension: '' };
  const [name, setName] = useState(parts.base);
  const [invalid, setInvalid] = useState(false);
  const hint = useId();
  const work = useDialogWorkHook({ close, t });
  const save = () => {
    const next = name.trim();
    if (!next) { setInvalid(true); return; }
    if (next + parts.extension === file.name || next === file.name) { close(); return; }
    void work.run(() => rename(file, next));
  };
  const error = invalid ? t('A name is required.') : work.error;
  return <form className="difm-card-details-name" noValidate onSubmit={(event) => { event.preventDefault(); save(); }}
    onKeyDown={(event) => {
      event.stopPropagation();
      if (event.key === 'Escape' && !work.pending) close();
    }}>
    <input data-virtual-focus value={name} maxLength={200} autoFocus aria-label={t('Name')} aria-invalid={invalid || undefined}
      aria-describedby={error ? hint : undefined} readOnly={work.pending}
      onChange={(event) => { setName(event.target.value); if (event.target.value.trim()) setInvalid(false); }} />
    {parts.extension && <span className="difm-card-details-extension" title={t('The extension stays the same')}>{parts.extension}</span>}
    <IconButton icon="check-line" label={t('Save')} disabled={work.pending} onClick={save} />
    <IconButton icon="close-line" label={t('Cancel')} disabled={work.pending} onClick={close} />
    {error && <p id={hint} role="alert" className="difm-card-details-error">{error}</p>}
  </form>;
}

/** The open Trash confirmation for a card; lives above virtual rows so scrolling never closes it. */
export function CardDialog({ request, close, ...props }: {
  request: CardRequest | undefined; actions: CardFileActions; Dialog: FileDialogPort; close: () => void; t: Translate;
}) {
  return request?.mode === 'trash' ? <TrashDialog key={request.file.key} file={request.file} close={close} {...props} /> : null;
}
