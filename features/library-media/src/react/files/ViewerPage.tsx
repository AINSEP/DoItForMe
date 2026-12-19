import type { FilesUi } from './ui.js';
import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useState } from 'react';
import { fileDetailsTabs, libraryReference, type FileDetailsTab, type PdfViewChanges, type PdfViewState } from '@difm/contracts';
import type { ConversationBridge } from '@difm/contracts';
import type { TasksBridge } from '@difm/contracts';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import { formatSize, useLibraryAction, useLibraryQuery } from '../library-state.js';
import type { FileEntry, FilesView } from '@difm/contracts/files';
import { ViewerSheet } from './ViewerSheet.js';
import { FilePreview, type ViewerEditors } from './FilePreview.js';
import { ImageReview, ItemReferences, ScanControls } from './LibraryDetails.js';
import { LabelsEditor } from './LabelsEditor.js';
import { InlineName } from './InlineName.js';
import { fileTypeLabel } from './file-type-label.js';
import { folderPath, kindIcon } from './files-model.js';
import { FolderPicker } from './FolderPicker.js';
import { useFilesSnapshot, type FilesPorts } from './use-files.js';
import { useFilesView } from './use-files-page.js';
import type { ViewerSession } from './viewer-session.js';
import './viewer.css';

type Props = {
  ui: FilesUi;
  ports: FilesPorts; session: ViewerSession; editors: ViewerEditors; back: () => void;
  tasks?: TasksBridge; conversations?: ConversationBridge;
};
type OpenFile = Pick<Props, 'ui' | 'ports' | 'tasks' | 'conversations'> & { entry: FileEntry };

function Metadata({ ui, entry, folder }: { entry: FileEntry; folder: string } & { ui: FilesUi }) {
  const { useFormats } = ui;
  const { t, locale } = useFormats();
  return <dl className="difm-file-viewer-meta">
    <dt>{t('Type')}</dt><dd>{t(fileTypeLabel(entry.mime) ?? entry.kind)}</dd>
    {entry.size !== undefined && <><dt>{t('Size')}</dt><dd>{formatSize({ size: entry.size }, locale)}</dd></>}
    {entry.modified !== undefined && <><dt>{t('Date modified')}</dt><dd>{new Date(entry.modified).toLocaleString(locale)}</dd></>}
    <dt>{t('Folder')}</dt><dd>{folder}</dd>
  </dl>;
}

function MoveFile({ useTHook = useT, ports, entry, folders, action }: Pick<OpenFile, 'ports' | 'entry'> & {
  folders: NonNullable<ReturnType<typeof useFilesSnapshot>['snapshot']>['folders']; action: ReturnType<typeof useLibraryAction>;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  const [destination, setDestination] = useState(entry.folderId ?? '');
  return <form className="difm-file-viewer-move" onSubmit={(event) => {
    event.preventDefault();
    const folderId = destination || null;
    if (folderId !== entry.folderId) void action.run({ work: async () => {
      if (folderId) await ports.files.run({ type: 'move', keys: [entry.key], folderId, fromFolderId: entry.folderId });
      else if (entry.folderId) await ports.files.run({ type: 'item-remove', keys: [entry.key], folderId: entry.folderId });
      return t('Moved 1 item.');
    } });
  }}>
    <FolderPicker label={t('Destination folder')} t={t} folders={folders} value={destination} onChange={setDestination}
      choices={[{ id: '', label: t('No folder') }]} disabled={action.busy}
      create={(name) => ports.files.run({ type: 'folder-create', name })} />
    <button className="difm-button" disabled={action.busy || destination === (entry.folderId ?? '')}>{t('Move')}</button>
  </form>;
}

function LibraryActions({ useTHook = useT, file: { entry, ports, ui }, item, action, download }: {
  file: OpenFile; item: NonNullable<ReturnType<typeof useViewerLibraryItem>>; action: ReturnType<typeof useLibraryAction>; download: () => void;
} & { useTHook?: typeof useT }) {
  const { IconButton } = ui;
  const t = useTHook();
  const { files, library, libraryActions } = ports;
  const { key } = entry;
  const run = (work: () => Promise<string | void>) => void action.run({ work });
  return <>
    <IconButton icon="download-2-line" label={t('Download file')} disabled={action.busy} onClick={download} />
    <IconButton icon="sparkling-line" label={t(item.shared ? 'Stop sharing' : 'Share with assistant')} aria-pressed={item.shared} disabled={action.busy}
      onClick={() => run(async () => {
        await files.run({ type: 'share', key, shared: !item.shared });
        return item.shared ? 'Sharing stopped.' : 'Available to the assistant.';
      })} />
    {item.shared && <IconButton icon="links-line" label={t('Copy reference')} onClick={() => run(() => ui.copyReference(item.id))} />}
    <ScanControls ui={ui} item={item} library={library} actions={libraryActions} action={action} />
  </>;
}

function FileActions({ useTHook = useT, entry, ports, action, folders, download, item, ui }: OpenFile & {
  action: ReturnType<typeof useLibraryAction>; folders: Parameters<typeof MoveFile>[0]['folders']; download: () => void;
  item: ReturnType<typeof useViewerLibraryItem>;
} & { useTHook?: typeof useT }) {
  const { IconButton } = ui;
  const t = useTHook();
  const [confirm, setConfirm] = useState(false);
  const { files } = ports;
  const { key, name } = entry;
  const run = (work: () => Promise<string | void>) => void action.run({ work });
  return <div className="difm-file-viewer-actions">
    <div className="difm-file-viewer-toolbar" role="toolbar" aria-label={t('File actions')}>
      {item && <LibraryActions file={{ entry, ports, ui }} item={item} action={action} download={download} />}
      {entry.can.duplicate && <IconButton icon="file-copy-2-line" label={t('Duplicate')} disabled={action.busy}
        onClick={() => run(async () => { await files.run({ type: 'duplicate', key }); return t('Duplicated.'); })} />}
      {entry.can.delete && <IconButton icon="delete-bin-line" label={t('Move to Trash')} className="difm-icon-button is-danger" disabled={action.busy}
        aria-expanded={confirm} onClick={() => setConfirm(true)} />}
    </div>
    {confirm && <div className="difm-file-viewer-confirm" role="group" aria-label={t('Move to Trash')}>
      <p>{t('Move {name} to Trash? You can restore it from Trash.', { name })}</p>
      <button type="button" className="difm-button" onClick={() => setConfirm(false)}>{t('Cancel')}</button>{' '}
      <button type="button" className="difm-button is-danger" disabled={action.busy} onClick={() => run(async () => {
        const result = await files.run({ type: 'delete', keys: [key] });
        if (result.failed.length) throw new Error(result.failed[0]?.message);
        await files.run({ type: 'open', folderId: entry.folderId });
      })}>{t('Confirm move to Trash')}</button>
    </div>}
    {entry.can.rename && <form onSubmit={(event) => {
      event.preventDefault();
      const value = String(new FormData(event.currentTarget).get('name') ?? '').trim();
      if (value && name !== value) run(async () => { await files.run({ type: 'rename', key, name: value }); return t('Renamed to {name}.', { name: value }); });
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

function useFileSelection(entry: FileEntry, { selectAssistantObject, clearAssistantObject }: FilesUi) {
  useEffect(() => {
    if (['pdf', 'document', 'sheet', 'deck', 'page'].includes(entry.preview)) return;
    const model = { id: entry.id, title: entry.name, kind: entry.preview === 'image' ? 'media' as const : 'file' as const };
    selectAssistantObject(model);
    return () => clearAssistantObject(model.id, model.kind);
  }, [entry.preview, entry.id, entry.name, selectAssistantObject, clearAssistantObject]);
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

const detailLabels = { details: 'Details', tags: 'Labels', actions: 'Actions' } as const;

function FileName({ file: { entry, ports }, action, as, t }: { file: OpenFile; action: ReturnType<typeof useLibraryAction>; as: 'h1' | 'strong'; t: ReturnType<typeof useT> }) {
  const rename = async (name: string) => {
    let done = false;
    await action.run({ work: async () => {
      await ports.files.run({ type: 'rename', key: entry.key, name });
      done = true;
      return t('Renamed to {name}.', { name });
    } });
    return done;
  };
  return <InlineName key={entry.name} name={entry.name} as={as} keepExtension={entry.type === 'library'} canRename={entry.can.rename}
    busy={action.busy} rename={rename} />;
}

function FileSheetContent({ file, section, action, item, download, useTHook = useT, useFilesSnapshotHook = useFilesSnapshot }: {
  file: OpenFile; section: FileDetailsTab;
  action: ReturnType<typeof useLibraryAction>; item: ReturnType<typeof useViewerLibraryItem>; download: () => void;
  useTHook?: typeof useT; useFilesSnapshotHook?: typeof useFilesSnapshot;
}) {
  const t = useTHook();
  const { entry, ports, tasks, conversations, ui } = file;
  const { snapshot } = useFilesSnapshotHook(ports);
  const folders = snapshot?.folders ?? [];
  const folder = folderPath(folders, entry.folderId).map(({ name }) => name).join(' / ') || t('No folder');
  return <div className="difm-file-viewer-sheet-content">
    {section === 'details' && <>
      <Metadata ui={ui} entry={entry} folder={folder} />
      {item && <ItemReferences ui={ui} item={item} library={ports.library} actions={ports.libraryActions} action={action} tasks={tasks} conversations={conversations} />}
    </>}
    {section === 'tags' && <LabelsEditor ui={ui} tags={entry.tags} target={{ key: entry.key }} files={ports.files} busy={action.busy} run={(work) => void action.run({ work })} />}
    {section === 'actions' && <FileActions {...file} folders={folders} action={action} item={item} download={download} />}
  </div>;
}
type OpenViewerProps = { file: OpenFile } & Pick<Props, 'session' | 'editors' | 'back'> & { useTHook: typeof useT; useLibraryActionHook: typeof useLibraryAction; useViewerLibraryItemHook: typeof useViewerLibraryItem; useFilesViewHook: typeof useFilesView; useSignedCopyHook: typeof useSignedCopy; useFileSelectionHook: typeof useFileSelection };

function useViewerSheetState(file: OpenFile, session: ViewerSession, action: ReturnType<typeof useLibraryAction>, useFilesViewHook: typeof useFilesView) {
  const { entry, ports, ui } = file;
  const { preferences: { inspector, sheetHeight }, update } = useFilesViewHook(ports.files);
  const pdf = entry.preview === 'pdf';
  const [pdfOpen, setPdfOpen] = useState(false);
  const { setPdfView } = session;
  const onPdfView = useCallback((view: PdfViewState) => {
    setPdfView(view);
    setPdfOpen(view.panelOpen);
  }, [setPdfView]);
  const open = pdf ? pdfOpen : inspector !== 'hidden';
  const choose = (section: FilesView['inspector']) => void action.run({ work: () => update({ inspector: section }) });
  const changePdfView = (changes: Pick<PdfViewChanges, 'panel' | 'panelOpen'>) =>
    void action.run({ work: async () => { await ui.invoke('pdf.set_view', { id: entry.id, ...changes }); } });
  return {
    pdf, open, inspector, sheetHeight, onPdfView, choose,
    toggle: (next: boolean) => { if (pdf) changePdfView({ panelOpen: next }); else choose(next ? 'details' : 'hidden'); },
    actions: () => { if (pdf) changePdfView({ panel: 'actions' }); else choose('actions'); },
    resize: (height: number) => void action.run({ work: () => update({ sheetHeight: height, inspector: inspector === 'hidden' ? 'details' : inspector }) }),
  };
}

type SheetState = ReturnType<typeof useViewerSheetState>;
type ViewerAction = ReturnType<typeof useLibraryAction>;
type ViewerItem = ReturnType<typeof useViewerLibraryItem>;

function FileSheetSummary({ file, item, action, download, showActions, t }: {
  file: OpenFile; item: ViewerItem; action: ViewerAction; download: () => void; showActions: () => void; t: ReturnType<typeof useT>;
}) {
  const { entry, ports, ui: { IconButton } } = file;
  return <>
    <FileName file={file} action={action} as="strong" t={t} />
    {item && <>
      <IconButton icon="download-2-line" label={t('Download file')} disabled={action.busy} onClick={download} />
      <IconButton icon="sparkling-line" label={t(item.shared ? 'Stop sharing' : 'Share with assistant')} aria-pressed={item.shared} disabled={action.busy}
        onClick={() => void action.run({ work: async () => {
          await ports.files.run({ type: 'share', key: entry.key, shared: !item.shared });
          return item.shared ? 'Sharing stopped.' : 'Available to the assistant.';
        } })} />
    </>}
    <IconButton icon="more-line" label={t('Actions')} onClick={showActions} />
  </>;
}

// The original decision followed a Viewer arrow that always sent users to Folders.
/** No back arrow: the Folders tab is the way back (owner, 2026-12-09). */
// The restored arrow uses workspace history. The Folders tab still switches tabs directly.
function ViewerHeading({ file, session, action, copy, sheet, t, back }: {
  file: OpenFile; session: ViewerSession; action: ViewerAction; copy?: string; sheet: SheetState; t: ReturnType<typeof useT>; back: () => void;
}) {
  const { entry, ports, ui: { IconButton } } = file;
  return <header className="difm-file-viewer-heading">
    <IconButton icon="arrow-left-line" label={t('Go back')} onClick={back} />
    <Glyph name={kindIcon(entry.kind)} size={20} />
    <FileName file={file} action={action} as="h1" t={t} />
    {copy && <button type="button" className="difm-button" onClick={() => void action.run({ work: async () => {
      await ports.files.run({ type: 'open', key: `library:${copy}`, folderId: session.folderId });
    } })}>{t('Open the signed copy')}</button>}
    <IconButton icon="layout-bottom-line" label={t(sheet.open ? 'Collapse viewer sheet' : 'Expand viewer sheet')}
      aria-expanded={sheet.open} onClick={() => sheet.toggle(!sheet.open)} />
  </header>;
}

type ViewedFileProps = Pick<OpenViewerProps, 'file' | 'session' | 'editors'> & {
  sheet: SheetState; action: ViewerAction; item: ViewerItem; t: ReturnType<typeof useT>;
};

function ViewedFile({ file, session, editors, sheet, action, item, t }: ViewedFileProps) {
  const { entry, ports, ui } = file;
  const { pdf, open, inspector, sheetHeight, onPdfView, choose, toggle, resize, actions } = sheet;
  const download = () => void action.run({ work: async () => {
    if (await ports.files.run({ type: 'download', key: entry.key })) return 'Copy saved.';
  } });
  const summary = <FileSheetSummary {...{ file, item, action, download, t }} showActions={actions} />;
  const renderTab = (section: FileDetailsTab) => <FileSheetContent {...{ file, section, action, item, download }} />;
  const preview = <div className="difm-file-viewer-content" data-type={entry.preview} aria-label={entry.name}>
    <FilePreview ui={ui} entry={entry} ports={ports} editors={editors} item={item} download={download} signRoute={Boolean(session.route?.sign)}
      onView={onPdfView} onOffice={session.setOfficeId} fileSheet={pdf ? { summary, tabs: { details: renderTab('details'), tags: renderTab('tags'), actions: renderTab('actions') } } : undefined} />
    {item?.kind === 'image' && <ImageReview item={item} library={ports.library} actions={ports.libraryActions} />}
  </div>;
  if (pdf) return preview;
  const active = inspector === 'hidden' ? 'details' : inspector;
  return <ViewerSheet open={open} height={sheetHeight} active={active}
    tabs={fileDetailsTabs.map((id) => ({ id, label: t(detailLabels[id]) }))}
    onClose={() => toggle(false)} onOpen={() => toggle(true)} onResize={resize}
    onSelect={(tab) => choose(tab as FileDetailsTab)} summary={summary}
    content={open ? renderTab(active) : undefined}>{preview}</ViewerSheet>;
}

function OpenViewer({ useTHook, useLibraryActionHook, useViewerLibraryItemHook, useFilesViewHook, useSignedCopyHook, useFileSelectionHook,
  useViewerSheetStateHook = useViewerSheetState, file, session, editors, back }: OpenViewerProps & { useViewerSheetStateHook?: typeof useViewerSheetState }) {
  const t = useTHook();
  const { entry, ports, ui } = file;
  const action = useLibraryActionHook();
  const item = useViewerLibraryItemHook(file);
  const sheet = useViewerSheetStateHook(file, session, action, useFilesViewHook);
  const copy = useSignedCopyHook(ports, entry);
  useFileSelectionHook(entry, ui);
  return <section className="difm-file-viewer" {...(entry.type === 'library' && ui.pageContext.entity({
    kind: 'library', id: entry.id, revision: null, reference: libraryReference(entry),
  }, true))} onKeyDown={(event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !sheet.open ||
      (event.target instanceof Element && event.target.closest('dialog[open]'))) return;
    event.stopPropagation();
    sheet.toggle(false);
  }}>
    <ViewerHeading {...{ file, session, action, copy, sheet, t, back }} />
    {action.error && <p role="alert" className="difm-file-viewer-notice">{t(action.error)}</p>}
    {action.status && <p role="status" className="difm-file-viewer-notice">{t(action.status)}</p>}
    <ViewedFile {...{ file, session, editors, sheet, action, item, t }} />
  </section>;
}

export function ViewerPage({ session, editors, back, useTHook = useT, ...props }: Props & { useTHook?: typeof useT }) {
  const t = useTHook();
  const entry = session.file?.entry;
  if (entry) return <OpenViewer useTHook={useTHook} useLibraryActionHook={useLibraryAction} useViewerLibraryItemHook={useViewerLibraryItem} useFilesViewHook={useFilesView} useSignedCopyHook={useSignedCopy} useFileSelectionHook={useFileSelection} file={{ ...props, entry }} session={session} editors={editors} back={back} key={entry.key} />;
  return <div className="difm-file-viewer-notice">
    {!session.route ? <p>{t('Open an item from a folder, Library, or Media.')}</p>
      : session.file?.error ? <p role="alert">{t(session.file.error)}</p>
        : <p role="status">{t('Opening file…')}</p>}
    <button type="button" className="difm-button" onClick={back}>{t('Go back')}</button>
  </div>;
}
