import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { sheetFormat } from '@difm/sheets';
import type { SheetsBridge } from '../../../contracts/sheets.ts';
import type { LibraryItem, LibraryLink } from '@difm/library';
import type { ConversationBridge } from '../../../contracts/bridge.ts';
import { legacyDocumentSource, libraryReference, type LibraryBridge } from '../../../contracts/library.ts';
import type { NotesBridge } from '../../../contracts/notes.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import { useTaskQuery } from '../tasks/task-query.ts';
import { DocumentPane } from './DocumentPane.tsx';
import { copySource, useNotesRead } from '../notes/shared.ts';
import { formatSize, useLibraryAction, useLibraryQuery, type LibrarySurface } from './library-state.ts';
import { LibraryVideo, MediaThumbnail } from './MediaPreview.tsx';

const SheetEditor = lazy(() => import('../sheets/SheetEditor.tsx'));
const PdfFile = lazy(() => import('../pdf/PdfFile.tsx'));

type ItemPorts = LibrarySurface & { item: LibraryItem; sheets?: SheetsBridge; notes?: NotesBridge };
type ItemDialog = ItemPorts & { tasks?: TasksBridge; conversations?: ConversationBridge; onClose: () => void };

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

function ItemPreview({ item, library, pdf, sheets, notes }: ItemPorts) {
  const t = useT();
  if (sheets && sheetFormat(item)) return <Suspense fallback={<p role="status">{t('Loading spreadsheet editor…')}</p>}>
    <SheetEditor item={item} sheets={sheets} />
  </Suspense>;
  if (item.mime === 'application/pdf') {
    return <Suspense fallback={<p role="status">{t('Loading PDF viewer…')}</p>}><PdfFile id={item.id} bridge={pdf} /></Suspense>;
  }
  if (item.kind === 'video') return <LibraryVideo id={item.id} library={library} />;
  if (notes && item.source === legacyDocumentSource) return <LinkedDocument item={item} notes={notes} />;
  if (item.kind === 'image') return <MediaThumbnail item={item} library={library} />;
  return <DocumentPreview item={item} library={library} />;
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

function ItemActions({ item, library, sheets, action, onClose }: Pick<ItemDialog, 'item' | 'library' | 'sheets' | 'onClose'> & {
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
  const remove = () => action.run({ work: async () => {
    if (await library.request({ type: 'delete', id })) onClose();
  } });
  return <div className="difm-library-controls">
    <button className="difm-button" disabled={action.busy} onClick={() => void save()}>{sheets && sheetFormat(item) ? t('Export original') : t('Save a copy')}</button>
    <button className="difm-button" disabled={action.busy} onClick={() => void share()}>{shared ? t('Stop sharing') : t('Share with assistant')}</button>
    {shared && <button className="difm-button" disabled={action.busy} onClick={() => void copy()}>{t('Copy reference')}</button>}
    <button className="difm-button difm-library-delete" disabled={action.busy} onClick={() => void remove()}>{t('Delete')}</button>
  </div>;
}

export function LibraryItemDialog({ item, library, pdf, sheets, tasks, notes, conversations, onClose }: ItemDialog) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const { locale } = useFormats();
  const title = useId();
  const action = useLibraryAction();
  useEffect(() => { dialog.current?.showModal(); }, []);
  const spreadsheet = sheets && sheetFormat(item);
  const classes = ['difm-library-dialog', spreadsheet && 'difm-sheet-dialog', item.mime === 'application/pdf' && 'difm-pdf-dialog'];
  return <dialog className={classes.filter(Boolean).join(' ')} ref={dialog} onClose={onClose} aria-labelledby={title}>
    <header>
      <div><h2 id={title}>{item.name}</h2><p>{item.mime} · {formatSize(item, locale)}</p></div>
      <button className="difm-button" onClick={onClose}>{t('Close')}</button>
    </header>
    <ItemPreview item={item} library={library} pdf={pdf} sheets={sheets} notes={notes} />
    <ItemActions item={item} library={library} sheets={sheets} action={action} onClose={onClose} />
    <TagEditor item={item} library={library} action={action} />
    <ItemReferences item={item} library={library} tasks={tasks} conversations={conversations} action={action} />
    {action.status && <p role="status">{t(action.status)}</p>}
    {action.error && <p role="alert">{t(action.error)}</p>}
  </dialog>;
}
