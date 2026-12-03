import { pageEntity } from '../../../features/first-call/renderer/index.ts';
import type { MediaPreviewChange } from '../../../contracts/media-edits.ts';
import { clearAssistantObject, selectAssistantObject } from '../../assistant-context.ts';
import { officeFileKind, officeHref } from '../../../contracts/office.ts';
import { readBridge } from '../../bridge.ts';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useFormats } from '../../i18n/index.ts';
import { flushSync } from 'react-dom';
import { useT } from '@jini-ai/ui';
import { WorkspaceDialog } from '../../components/WorkspaceDialog.tsx';
import { sheetFormat } from '@difm/sheets';
import type { SheetsBridge } from '../../../contracts/sheets.ts';
import type { LibraryItem, LibraryLink } from '@difm/library';
import type { ConversationBridge } from '../../../contracts/bridge.ts';
import { canScan } from '../../../contracts/ocr.ts';
import { legacyDocumentSource, libraryReference, type LibraryBridge } from '../../../contracts/library.ts';
import type { NotesBridge } from '../../../contracts/notes.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import { useTaskQuery } from '../tasks/task-query.ts';
import { DocumentPane } from './DocumentPane.tsx';
import { copySource, useNotesRead } from '../notes/shared.ts';
import { formatSize, libraryError, useLibraryAction, useLibraryQuery, type LibrarySurface } from './library-state.ts';
import { LibraryVideo, MediaThumbnail, useBlobUrl } from './MediaPreview.tsx';

const ScanDialog = lazy(() => import('./ocr/ScanDialog.tsx').then(({ ScanDialog }) => ({ default: ScanDialog })));


type ItemPorts = LibrarySurface & { item: LibraryItem; sheets?: SheetsBridge; notes?: NotesBridge };
type ItemDialog = ItemPorts & { tasks?: TasksBridge; conversations?: ConversationBridge; onClose: () => void };
type OpenItemDialog = ItemDialog & { onTrash: () => Promise<void>; trashError: string };

function LinkedDocument({ item, notes }: { item: LibraryItem; notes: NotesBridge }) {
  const t = useT();
  const read = useCallback(() => notes.getDocument({ id: item.id }), [notes, item.id]);
  const entry = useNotesRead({ bridge: notes, read });
  if (entry?.error) return <p role="alert">{t(entry.error)}</p>;
  return entry?.value ? <DocumentPane bridge={notes} entry={entry.value} copy={copySource} />
    : <p role="status">{t('Reading document…')}</p>;
}

function DocumentPreview({ item, library }: Pick<ItemPorts, 'item' | 'library'>) {
  const t = useT();
  const read = useCallback(() => library.request({ type: 'text', id: item.id }), [library, item.id]);
  const result = useLibraryQuery({ bridge: library, read });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  if (!result) return <p role="status">{t('Reading document…')}</p>;
  if (!result.data) return <p className="difm-library-preview-note">{t('Save a copy to open this file.')}</p>;
  return <>
    <pre className="difm-library-text">{result.data.text}</pre>
    {result.data.truncated && <p role="status">{t('Showing an excerpt. Save a copy to read the full file.')}</p>}
  </>;
}

function OpenPdf({ item, pdf }: Pick<ItemPorts, 'item' | 'pdf'>) {
  const t = useT();
  const action = useLibraryAction();
  return <div className="difm-library-controls">
    <button type="button" className="difm-button is-primary" disabled={action.busy}
      onClick={() => void action.run({ work: async () => { await pdf.open({ id: item.id }); } })}>{t('Open in PDFs')}</button>
    {action.error && <p role="alert">{t(action.error)}</p>}
  </div>;
}

function ItemPreview({ item, library, pdf, notes }: ItemPorts) {
  if (officeFileKind(item)) return <OpenInOffice item={item} />;
  if (item.mime === 'application/pdf') {
    return <OpenPdf item={item} pdf={pdf} />;
  }
  if (item.kind === 'video') return <LibraryVideo id={item.id} library={library} />;
  if (notes && item.source === legacyDocumentSource) return <LinkedDocument item={item} notes={notes} />;
  if (item.kind === 'image') return <MediaThumbnail item={item} library={library} />;
  return <DocumentPreview item={item} library={library} />;
}

function OpenInOffice({ item }: { item: LibraryItem }) {
  const t = useT();
  const action = useLibraryAction();
  const open = () => void action.run({ work: async () => {
    const views = readBridge({ win: window })?.views;
    if (!views) throw new Error('Office is unavailable.');
    const office = await views.request({ type: 'office', command: { type: 'library', id: item.id } });
    location.hash = officeHref(office);
  } });
  return <div className="difm-library-controls"><button type="button" className="difm-button is-primary" disabled={action.busy} onClick={open}>{t('Open in Office')}</button>
    {action.error && <p role="alert">{t(action.error)}</p>}</div>;
}

function TagEditor({ item, library, action }: Pick<ItemPorts, 'item' | 'library'> & { action: ReturnType<typeof useLibraryAction> }) {
  const t = useT();
  const [input, setInput] = useState(item.tags.join(', '));
  const submit = () => action.run({ work: async () => {
    const tags = input.split(',').map((tag) => tag.trim()).filter(Boolean);
    if (tags.length > 20 || tags.some((tag) => tag.length > 48)) throw new Error('Use up to 20 tags with up to 48 characters each.');
    await library.request({ type: 'tags', id: item.id, tags });
    return 'Tags saved.';
  } });
  return <form className="difm-library-controls" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <label>{t('Tags')}{' '}<input value={input} onChange={(event) => setInput(event.target.value)} placeholder={t('Separate tags with commas')} maxLength={1000} /></label>
    <button className="difm-button" disabled={action.busy}>{t('Save tags')}</button>
  </form>;
}

type TaskChoice = { id: string; title: string };

function AttachTask({ library, item, choices, action }: Pick<ItemDialog, 'library' | 'item'> & {
  choices: TaskChoice[]; action: ReturnType<typeof useLibraryAction>;
}) {
  const t = useT();
  const [taskId, setTaskId] = useState('');
  const attach = () => action.run({ work: async () => {
    await library.request({ type: 'link', id: item.id, link: { kind: 'task', targetId: taskId } });
    setTaskId('');
    return 'Attached to task.';
  } });
  return <form className="difm-library-controls" onSubmit={(event) => { event.preventDefault(); void attach(); }}>
    <label>{t('Task')}{' '}<select value={taskId} onChange={(event) => setTaskId(event.target.value)} disabled={!choices.length}>
      <option value="">{choices.length ? t('Choose a task') : t('No available tasks')}</option>
      {choices.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
    </select></label>
    <button className="difm-button" disabled={action.busy || !taskId}>{t('Attach to task')}</button>
  </form>;
}

function UsedIn({ library, links, tasks, conversations }: {
  library: LibraryBridge; links: LibraryLink[]; tasks?: TaskChoice[]; conversations?: ConversationBridge;
}) {
  const t = useT();
  const hasChats = links.some(({ kind }) => kind === 'chat');
  const read = useCallback(async () => hasChats ? conversations?.list() : undefined, [conversations, hasChats]);
  const chats = useLibraryQuery({ bridge: library, read })?.data;
  return <section className="difm-library-used-in">
    <h3>{t('Used in')}</h3>
    {links.length === 0 ? <p>{t('No references yet.')}</p> : <ul>
      {links.map(({ kind, targetId }) => <li key={kind + ':' + targetId}>
        {kind === 'chat' && <a href={'#/chat?conversation=' + encodeURIComponent(targetId)}>
          {chats?.find(({ id }) => id === targetId)?.title || t('Chat')}
        </a>}
        {kind === 'task' && <a href={'#/tasks?task=' + encodeURIComponent(targetId)}>
          {tasks?.find(({ id }) => id === targetId)?.title || t('Task')}
        </a>}
        {kind === 'plugin' && <span>{targetId}</span>}
      </li>)}
    </ul>}
  </section>;
}

function ItemReferences({ library, item, action, tasks, conversations }: Pick<ItemDialog, 'library' | 'item' | 'tasks' | 'conversations'> & {
  action: ReturnType<typeof useLibraryAction>;
}) {
  const t = useT();
  const readLinks = useCallback(() => library.request({ type: 'links', id: item.id }), [library, item.id]);
  const readTasks = useCallback(() => tasks?.list({}), [tasks]);
  const linked = useLibraryQuery({ bridge: library, read: readLinks });
  const { data: taskList = [], error: taskError } = useTaskQuery({ bridge: tasks, read: readTasks });
  if (!linked) return <p role="status">{t('Loading references…')}</p>;
  if (linked.error) return <p role="alert">{t(linked.error)}</p>;
  const links = linked.data ?? [];
  const attached = new Set(links.filter(({ kind }) => kind === 'task').map(({ targetId }) => targetId));
  const choices = taskList.filter(({ id }) => !attached.has(id));
  return <>
    <UsedIn library={library} links={links} tasks={taskList} conversations={conversations} />
    {tasks && <AttachTask item={item} library={library} choices={choices} action={action} />}
    {taskError && <p role="alert">{t(taskError)}</p>}
  </>;
}

function ItemActions({ item, library, sheets, action, onTrash }: Pick<OpenItemDialog, 'item' | 'library' | 'sheets' | 'onTrash'> & {
  action: ReturnType<typeof useLibraryAction>;
}) {
  const t = useT();
  const { id, shared } = item;
  const share = () => action.run({ work: async () => {
    await library.request({ type: 'share', id, shared: !shared });
    return shared ? 'Sharing stopped.' : 'Available to the assistant.';
  } });
  const copy = () => action.run({ work: async () => {
    const reference = libraryReference(item);
    try { await navigator.clipboard.writeText(reference); return 'Reference copied.'; }
    catch { return reference; }
  } });
  const save = () => action.run({ work: async () => {
    if (await library.request({ type: 'export', id })) return 'Copy saved.';
  } });
  return <div className="difm-library-controls">
    <button className="difm-button" disabled={action.busy} onClick={() => void save()}>{t(sheets && sheetFormat(item) ? 'Export original' : 'Save a copy')}</button>
    <button className="difm-button" disabled={action.busy} onClick={() => void share()}>{t(shared ? 'Stop sharing' : 'Share with assistant')}</button>
    {shared && <button className="difm-button" disabled={action.busy} onClick={() => void copy()}>{t('Copy reference')}</button>}
    <button className="difm-button difm-library-delete" disabled={action.busy} onClick={() => {
      if (window.confirm(t('Move “{name}” to Trash?', { name: item.name }))) void onTrash();
    }}>{t('Move to Trash')}</button>
  </div>;
}

function ImageProposal({ preview, review, busy }: { preview: MediaPreviewChange; review: (token: string, accept: boolean) => void; busy: boolean }) {
  const t = useT();
  const url = useBlobUrl({ bytes: preview.thumbnail });
  const { name, operation, token, width, height } = preview;
  return <section className="difm-media-proposal" aria-label={t('Image edit preview')}>
    <h3>{t('Image edit preview')}</h3><p>{name} · {operation}{width ? t(' · {width} × {height} px', { width, height: height ?? 0 }) : ''}</p>
    {operation === 'tag' && <p>{preview.tags.join(', ')}</p>}
    {url && <img src={url} alt={t('Proposed image')} />}
    <div className="difm-library-controls">
      <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => review(token, true)}>{t('Apply image edit')}</button>
      <button type="button" className="difm-button" disabled={busy} onClick={() => review(token, false)}>{t('Dismiss preview')}</button>
    </div>
  </section>;
}

function ImageReview({ item, library }: Pick<ItemPorts, 'item' | 'library'>) {
  const t = useT();
  const id = item.id;
  const read = useCallback(() => library.request({ type: 'mediaState', id }), [library, id]);
  const state = useLibraryQuery({ bridge: library, read });
  const action = useLibraryAction();
  const { data, error } = state ?? {};
  const review = (token: string, accept: boolean) => action.run({ work: async () => {
    await library.request({ type: 'mediaReview', id, token, accept });
    return accept ? 'Image edit applied.' : 'Preview dismissed.';
  } });
  const undo = (revision: string) => action.run({ work: async () => {
    await library.request({ type: 'mediaUndo', id, revision });
    return 'Image edit undone.';
  } });
  const issue = action.error || error;
  return <div className="difm-media-review">
    {data && <ImageReviewState state={data} action={action} review={(token, accept) => { void review(token, accept); }} undo={(revision) => { void undo(revision); }} />}
    {action.status && <p role="status">{t(action.status)}</p>}
    {issue && <p role="alert">{t(issue)}</p>}
  </div>;
}

function ImageReviewState({ state, action, review, undo }: {
  state: import('../../../contracts/media-edits.ts').MediaEditState; action: ReturnType<typeof useLibraryAction>;
  review: (token: string, accept: boolean) => void; undo: (revision: string) => void;
}) {
  const t = useT();
  return <>
    {state.width && <p>{state.width} × {state.height} {t('px')}</p>}
    {state.preview && <ImageProposal preview={state.preview} review={review} busy={action.busy} />}
    {state.canUndo && <button type="button" className="difm-button" disabled={action.busy} onClick={() => undo(state.revision)}>{t('Undo image edit')}</button>}
  </>;
}

function ImageWorkspace(props: OpenItemDialog) {
  const t = useT();
  const { item, library, onClose } = props;
  useEffect(() => {
    selectAssistantObject({ id: item.id, kind: 'media', title: item.name });
    return () => clearAssistantObject(item.id, 'media');
  }, [item.id, item.name]);
  return <section className="difm-library-dialog difm-image-workspace" aria-label={item.name}
    {...pageEntity({ kind: 'library', id: item.id, revision: null, reference: 'LIB:' + item.id }, true)}>
    <ItemDetails {...props} />
    <ImageReview item={item} library={library} />
    <button type="button" className="difm-button" onClick={onClose}>{t('Back to files')}</button>
  </section>;
}

export function LibraryItemDialog(props: ItemDialog) {
  const [moving, setMoving] = useState(false);
  const [trashError, setTrashError] = useState('');
  const onTrash = async () => {
    // Unsubscribe the dialog's item reads before the Trash change reaches them.
    flushSync(() => setMoving(true));
    setTrashError('');
    try {
      if (await props.library.request({ type: 'delete', id: props.item.id })) return props.onClose();
    } catch (error) { setTrashError(libraryError({ error })); }
    setMoving(false);
  };
  if (moving) return null;
  const opened = { ...props, onTrash, trashError };
  return props.item.kind === 'image' ? <ImageWorkspace {...opened} /> : <FileDialog {...opened} />;
}

function FileDialog({ item, library, pdf, sheets, tasks, notes, conversations, onClose, onTrash, trashError }: OpenItemDialog) {
  const { t, locale } = useFormats();
  const action = useLibraryAction();
  const size = sheets && sheetFormat(item) ? 'wide' : item.mime === 'application/pdf' ? 'large' : 'medium';
  return <WorkspaceDialog title={item.name} size={size} onClose={onClose}>
    <div className="difm-dialog-layout">
      <div className="difm-dialog-body difm-library-preview"
        {...pageEntity({ kind: 'library', id: item.id, revision: null, reference: 'LIB:' + item.id }, true)}>
        <p className="difm-library-file-meta">{item.mime} · {formatSize(item, locale)}</p>
        <ItemPreview item={item} library={library} pdf={pdf} sheets={sheets} notes={notes} />
        <ScanControls item={item} library={library} action={action} />
        <TagEditor key={item.tags.join(',')} item={item} library={library} action={action} />
        <ItemReferences item={item} library={library} tasks={tasks} conversations={conversations} action={action} />
        {action.status && <p role="status">{t(action.status)}</p>}
        {(action.error || trashError) && <p role="alert">{t(action.error || trashError)}</p>}
      </div>
      <footer className="difm-dialog-footer">
        <ItemActions item={item} library={library} sheets={sheets} action={action} onTrash={onTrash} />
      </footer>
    </div>
  </WorkspaceDialog>;
}

function ScanControls({ item, library, action }: Pick<ItemPorts, 'item' | 'library'> & { action: ReturnType<typeof useLibraryAction> }) {
  const t = useT();
  const [showScan, setShowScan] = useState(false);
  if (!canScan(item)) return null;
  return <>
    <div className="difm-library-controls">
      <button className="difm-button" disabled={action.busy} onClick={() => setShowScan(true)}>{t('Scan & extract')}</button>
    </div>
    {showScan && <Suspense fallback={<p role="status">{t('Loading scan tools…')}</p>}>
      <ScanDialog item={item} library={library} onClose={() => setShowScan(false)} />
    </Suspense>}
  </>;
}

function ItemDetails({ item, library, pdf, sheets, notes, tasks, conversations, onClose, onTrash, trashError }: OpenItemDialog) {
  const { t, locale } = useFormats();
  const action = useLibraryAction();
  return <>
    <header>
      <div><h2>{item.name}</h2><p>{item.mime} · {formatSize(item, locale)}</p></div>
      <button className="difm-button" onClick={onClose}>{t('Close')}</button>
    </header>
    <ItemPreview item={item} library={library} pdf={pdf} sheets={sheets} notes={notes} />
    <ScanControls item={item} library={library} action={action} />
    <ItemActions item={item} library={library} sheets={sheets} action={action} onTrash={onTrash} />
    <TagEditor key={item.tags.join(',')} item={item} library={library} action={action} />
    <ItemReferences item={item} library={library} tasks={tasks} conversations={conversations} action={action} />
    {action.status && <p role="status">{t(action.status)}</p>}
    {(action.error || trashError) && <p role="alert">{t(action.error || trashError)}</p>}
  </>;
}
