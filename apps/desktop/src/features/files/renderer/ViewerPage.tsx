import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useCallback, useEffect, useState } from 'react';
import { libraryReference } from '../../../contracts/library.ts';
import { pageEntity } from '../../first-call/renderer/index.ts';
import type { ConversationBridge } from '../../../contracts/bridge.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import { Glyph, IconButton } from '../../../renderer/shared/IconButton.tsx';
import { clearAssistantObject, selectAssistantObject } from '../../../renderer/shared/assistant-selection.ts';
import { useFormats } from '../../../renderer/i18n/index.ts';
import { formatSize, useLibraryAction, useLibraryQuery } from '../../../renderer/pages/library/library-state.ts';
import type { FileEntry, FilesView } from '../contracts/index.ts';
import { FilePreview, type ViewerEditors } from './FilePreview.tsx';
import { ImageReview, ItemReferences, ScanControls } from './LibraryDetails.tsx';
import { LabelsEditor } from './LabelsEditor.tsx';
import { fileTypeLabel } from './file-type-label.ts';
import { folderPath, kindIcon } from './files-model.ts';
import { useFilesSnapshot, type FilesPorts } from './use-files.ts';
import { useFilesView } from './use-files-page.ts';
import type { ViewerSession } from './viewer-session.ts';
import './viewer.css';

type Props = {
  ports: FilesPorts; session: ViewerSession; editors: ViewerEditors; back: () => void;
  tasks?: TasksBridge; conversations?: ConversationBridge;
};
type OpenFile = Pick<Props, 'ports' | 'tasks' | 'conversations'> & { entry: FileEntry };

function Metadata({ entry, folder }: { entry: FileEntry; folder: string }) {
  const { t, locale } = useFormats();
  return <dl className="difm-file-viewer-meta">
    <dt>{t('Type')}</dt><dd>{t(fileTypeLabel(entry.mime) ?? entry.kind)}</dd>
    {entry.size !== undefined && <><dt>{t('Size')}</dt><dd>{formatSize({ size: entry.size }, locale)}</dd></>}
    {entry.modified !== undefined && <><dt>{t('Date modified')}</dt><dd>{new Date(entry.modified).toLocaleString(locale)}</dd></>}
    <dt>{t('Folder')}</dt><dd>{folder}</dd>
  </dl>;
}

function MoveFile({ ports, entry, folders, action }: Pick<OpenFile, 'ports' | 'entry'> & {
  folders: NonNullable<ReturnType<typeof useFilesSnapshot>['snapshot']>['folders']; action: ReturnType<typeof useLibraryAction>;
}) {
  const t = useT();
  return <form onSubmit={(event) => {
    event.preventDefault();
    const folderId = String(new FormData(event.currentTarget).get('folder') ?? '') || null;
    if (folderId !== entry.folderId) void action.run({ work: async () => {
      if (folderId) await ports.files.request({ type: 'move', keys: [entry.key], folderId, fromFolderId: entry.folderId });
      else if (entry.folderId) await ports.files.request({ type: 'item-remove', keys: [entry.key], folderId: entry.folderId });
      return t('Moved 1 item.');
    } });
  }}>
    <label>{t('Destination folder')}<select name="folder" defaultValue={entry.folderId ?? ''}>
      <option value="">{t('No folder')}</option>
      {folders.map(({ id }) => <option key={id} value={id}>{folderPath(folders, id).map(({ name }) => name).join(' / ')}</option>)}
    </select></label>
    <button className="difm-button" disabled={action.busy}>{t('Move')}</button>
  </form>;
}

function LibraryActions({ file: { entry, ports }, item, action, download }: {
  file: OpenFile; item: NonNullable<ReturnType<typeof useViewerLibraryItem>>; action: ReturnType<typeof useLibraryAction>; download: () => void;
}) {
  const t = useT();
  const { files, library } = ports;
  const { key } = entry;
  const run = (work: () => Promise<string | void>) => void action.run({ work });
  return <>
    <IconButton icon="download-2-line" label={t('Download file')} disabled={action.busy} onClick={download} />
    <IconButton icon="sparkling-line" label={t(item.shared ? 'Stop sharing' : 'Share with assistant')} aria-pressed={item.shared} disabled={action.busy}
      onClick={() => run(async () => {
        await files.request({ type: 'share', key, shared: !item.shared });
        return item.shared ? 'Sharing stopped.' : 'Available to the assistant.';
      })} />
    {item.shared && <IconButton icon="links-line" label={t('Copy reference')} onClick={() => run(async () => {
      const reference = libraryReference(item);
      try { await navigator.clipboard.writeText(reference); return 'Reference copied.'; }
      catch { return reference; }
    })} />}
    <ScanControls item={item} library={library} action={action} />
  </>;
}

function FileActions({ entry, ports, action, folders, download, item }: OpenFile & {
  action: ReturnType<typeof useLibraryAction>; folders: Parameters<typeof MoveFile>[0]['folders']; download: () => void;
  item: ReturnType<typeof useViewerLibraryItem>;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const { files } = ports;
  const { key, name } = entry;
  const run = (work: () => Promise<string | void>) => void action.run({ work });
  return <div className="difm-file-viewer-actions">
    <div className="difm-file-viewer-toolbar" role="toolbar" aria-label={t('File actions')}>
      {item && <LibraryActions file={{ entry, ports }} item={item} action={action} download={download} />}
      {entry.can.duplicate && <IconButton icon="file-copy-2-line" label={t('Duplicate')} disabled={action.busy}
        onClick={() => run(async () => { await files.request({ type: 'duplicate', key }); return t('Duplicated.'); })} />}
      {entry.can.delete && <IconButton icon="delete-bin-line" label={t('Move to Trash')} className="difm-icon-button is-danger" disabled={action.busy}
        aria-expanded={confirm} onClick={() => setConfirm(true)} />}
    </div>
    {confirm && <div className="difm-file-viewer-confirm" role="group" aria-label={t('Move to Trash')}>
      <p>{t('Move {name} to Trash? You can restore it from Trash.', { name })}</p>
      <button type="button" className="difm-button" onClick={() => setConfirm(false)}>{t('Cancel')}</button>{' '}
      <button type="button" className="difm-button is-danger" disabled={action.busy} onClick={() => run(async () => {
        const result = await files.request({ type: 'delete', keys: [key] });
        if (result.failed.length) throw new Error(result.failed[0]?.message);
        await files.request({ type: 'open', folderId: entry.folderId });
      })}>{t('Confirm move to Trash')}</button>
    </div>}
    {entry.can.rename && <form onSubmit={(event) => {
      event.preventDefault();
      const value = String(new FormData(event.currentTarget).get('name') ?? '').trim();
      if (value && name !== value) run(async () => { await files.request({ type: 'rename', key, name: value }); return t('Renamed to {name}.', { name: value }); });
    }}>
      <label>{t('Name')}<input name="name" required defaultValue={name} key={name} maxLength={200} /></label>
      <button className="difm-button" disabled={action.busy}>{t('Rename')}</button>
    </form>}
    <MoveFile key={entry.folderId ?? ''} entry={entry} ports={ports} folders={folders} action={action} />
  </div>;
}

function useViewerLibraryItem({ ports: { library }, entry }: Pick<OpenFile, 'entry' | 'ports'>) {
  const read = useCallback(async () => entry.libraryId ? library.request({ type: 'get', id: entry.libraryId }) : undefined, [library, entry.libraryId]);
  return useLibraryQuery({ bridge: library, read })?.data ?? undefined;
}

function useFileSelection(entry: FileEntry) {
  useEffect(() => {
    if (['pdf', 'document', 'sheet', 'deck', 'board', 'page'].includes(entry.preview)) return;
    const model = { id: entry.id, title: entry.name, kind: entry.preview === 'image' ? 'media' as const : 'file' as const };
    selectAssistantObject(model);
    return () => clearAssistantObject(model.id, model.kind);
  }, [entry.preview, entry.id, entry.name]);
}

function useSignedCopy(ports: FilesPorts, entry: FileEntry) {
  const [copy, setCopy] = useState<string>();
  useEffect(() => {
    if (entry.preview !== 'pdf') return;
    let live = true;
    const refresh = () => void ports.pdf.list({}).then((items) => {
      if (live) setCopy(items.find(({ id }) => id === entry.id)?.signing.signedCopyId);
    }, () => undefined);
    refresh();
    const stop = ports.pdf.onChanged({ listener: refresh });
    return () => { live = false; stop(); };
  }, [ports.pdf, entry.id, entry.name, entry.preview]);
  return copy;
}

function Inspector({ file, section, choose, action, item, download }: {
  file: OpenFile; section: Exclude<FilesView['inspector'], 'hidden'>; choose: (section: FilesView['inspector']) => void;
  action: ReturnType<typeof useLibraryAction>; item: ReturnType<typeof useViewerLibraryItem>; download: () => void;
}) {
  const t = useT();
  const { entry, ports, tasks, conversations } = file;
  const { snapshot } = useFilesSnapshot(ports);
  const folders = snapshot?.folders ?? [];
  const folder = folderPath(folders, entry.folderId).map(({ name }) => name).join(' / ') || t('No folder');
  return <aside className="difm-file-viewer-inspector" aria-label={t('File details')}>
    <div className="difm-file-viewer-inspector-head">
      <TabBar tabs={[{ id: 'details', label: t('Details') }, { id: 'tags', label: t('Labels') }, { id: 'actions', label: t('Actions') }]}
        activeId={section} ariaLabel={t('File details')} onChange={(id) => choose(id as FilesView['inspector'])} />
      <IconButton icon="close-line" label={t('Close details panel')} className="difm-icon-button difm-file-viewer-inspector-close" onClick={() => choose('hidden')} />
    </div>
    <div className="difm-file-viewer-inspector-body" role="tabpanel" aria-label={t(section === 'details' ? 'Details' : section === 'tags' ? 'Labels' : 'Actions')}>
      {section === 'details' && <>
        <Metadata entry={entry} folder={folder} />
        {item && <ItemReferences item={item} library={ports.library} action={action} tasks={tasks} conversations={conversations} />}
      </>}
      {section === 'tags' && <LabelsEditor tags={entry.tags} target={{ key: entry.key }} files={ports.files} busy={action.busy} run={(work) => void action.run({ work })} />}
      {section === 'actions' && <FileActions {...file} folders={folders} action={action} item={item} download={download} />}
    </div>
  </aside>;
}

function OpenViewer({ file, session, editors, back }: { file: OpenFile; session: ViewerSession; editors: ViewerEditors; back: () => void }) {
  const t = useT();
  const { entry, ports } = file;
  const action = useLibraryAction();
  const item = useViewerLibraryItem(file);
  const { preferences: { inspector }, update } = useFilesView(ports.files);
  const copy = useSignedCopy(ports, entry);
  useFileSelection(entry);
  const choose = (section: FilesView['inspector']) => void action.run({ work: () => update({ inspector: section }) });
  const download = () => void action.run({ work: async () => {
    if (await ports.files.request({ type: 'download', key: entry.key })) return 'Copy saved.';
  } });
  return <section className="difm-file-viewer" {...(entry.type === 'library' && pageEntity({
    kind: 'library', id: entry.id, revision: null, reference: libraryReference(entry),
  }, true))} onKeyDown={(event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || inspector === 'hidden') return;
    event.stopPropagation();
    choose('hidden');
  }}>
    <header className="difm-file-viewer-heading">
      <IconButton icon="arrow-left-line" label={t('Back to folder')} onClick={back} />
      <Glyph name={kindIcon(entry.kind)} size={20} />
      <h1 title={entry.name}>{entry.name}</h1>
      {copy && <button type="button" className="difm-button" onClick={() => void action.run({ work: async () => {
        await ports.files.request({ type: 'open', key: `library:${copy}`, folderId: session.folderId });
      } })}>{t('Open the signed copy')}</button>}
      <IconButton icon="side-bar-line" label={t(inspector === 'hidden' ? 'Show file details' : 'Hide file details')} aria-pressed={inspector !== 'hidden'}
        onClick={() => choose(inspector === 'hidden' ? 'details' : 'hidden')} />
    </header>
    {action.error && <p role="alert" className="difm-file-viewer-notice">{t(action.error)}</p>}
    {action.status && <p role="status" className="difm-file-viewer-notice">{t(action.status)}</p>}
    <div className="difm-file-viewer-layout" data-inspector={inspector !== 'hidden'}>
      <div className="difm-file-viewer-content" data-type={entry.preview} aria-label={entry.name}>
        <FilePreview entry={entry} ports={ports} editors={editors} item={item} download={download} signRoute={Boolean(session.route?.sign)}
          onView={session.setPdfView} onOffice={session.setOfficeId} />
        {item?.kind === 'image' && <ImageReview item={item} library={ports.library} />}
      </div>
      {inspector !== 'hidden' && <Inspector file={file} section={inspector} choose={choose} action={action} item={item} download={download} />}
    </div>
  </section>;
}

export function ViewerPage({ session, editors, back, ...props }: Props) {
  const t = useT();
  const entry = session.file?.entry;
  if (entry) return <OpenViewer file={{ ...props, entry }} session={session} editors={editors} back={back} key={entry.key} />;
  return <div className="difm-file-viewer-notice">
    {!session.route ? <p>{t('Open an item from a folder, Library, or Media.')}</p>
      : session.file?.error ? <p role="alert">{t(session.file.error)}</p>
        : <p role="status">{t('Opening file…')}</p>}
    <button type="button" className="difm-button" onClick={back}>{t('Back to folder')}</button>
  </div>;
}
