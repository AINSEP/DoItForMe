import { useRef, useState, type DragEvent } from 'react';
import { RemixIcon as Glyph, useT } from '@jini-ai/ui';
import type { FilesUi, NewFileKind } from './ui.js';
import { acceptFolderDrop, dropIntoFolder, uploadToFolder } from './folder-drag.js';
import { useFileAction, type FilesPorts } from './use-files.js';

const newFiles: readonly { kind: NewFileKind; icon: string; label: string; title: string }[] = [
  { kind: 'document', icon: 'file-text-line', label: 'New document', title: 'Untitled document' },
  { kind: 'sheet', icon: 'table-line', label: 'New spreadsheet', title: 'Untitled spreadsheet' },
  { kind: 'deck', icon: 'slideshow-line', label: 'New presentation', title: 'Untitled presentation' },
];

/** One place to bring files in or start a new one, so open files need no drop strip of their own. */
export function AddPage({ ui, ports, folderId, useTHook = useT, useFileActionHook = useFileAction }: {
  ui: FilesUi; ports: FilesPorts; folderId: string | null;
} & { useTHook?: typeof useT; useFileActionHook?: typeof useFileAction }) {
  const t = useTHook();
  const { files } = ports;
  const { busy, error, status, run } = useFileActionHook();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const create = ({ kind, title }: typeof newFiles[number]) => void run(async () => {
    const key = await ui.createFile({ kind, title: t(title) });
    if (folderId) await files.run({ type: 'move', keys: [key], folderId });
    await files.run({ type: 'open', key, folderId, target: 'viewer' });
  });
  const drop = (event: DragEvent) => {
    setOver(false);
    if (!acceptFolderDrop(event) || busy) return;
    void run(() => dropIntoFolder(event, files, folderId));
  };
  return <section className="difm-add-page" aria-busy={busy}>
    <button type="button" className="difm-add-drop" data-over={over} disabled={busy} onClick={() => input.current?.click()}
      onDragOver={(event) => { if (acceptFolderDrop(event)) setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <Glyph name="upload-2-line" size={28} />
      <strong>{t(busy ? 'Working…' : 'Drop files here or choose files')}</strong>
      <span>{t('Documents, spreadsheets, presentations, PDFs, images and media')}</span>
    </button>
    <input ref={input} type="file" hidden multiple aria-label={t('Upload files')} onChange={(event) => {
      const chosen = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = '';
      if (chosen.length) void run(() => uploadToFolder(files, chosen, folderId));
    }} />
    {error && <p role="alert">{t(error)}</p>}
    {status && <p role="status">{t(status)}</p>}
    <div className="difm-add-new" role="group" aria-label={t('New file')}>
      {newFiles.map((file) => <button type="button" className="difm-button" key={file.kind} disabled={busy} onClick={() => create(file)}>
        <Glyph name={file.icon} size={18} />{t(file.label)}
      </button>)}
    </div>
  </section>;
}
