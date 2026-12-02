import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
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
import { formatSize, useLibraryAction, useLibraryQuery, type LibrarySurface } from './library-state.ts';
import { LibraryVideo, MediaThumbnail } from './MediaPreview.tsx';

const ScanDialog = lazy(() => import('./ocr/ScanDialog.tsx').then(({ ScanDialog }) => ({ default: ScanDialog })));
const SheetEditor = lazy(() => import('../sheets/SheetEditor.tsx'));
const PdfFile = lazy(() => import('../pdf/PdfFile.tsx'));

type ItemPorts = LibrarySurface & { item: LibraryItem; sheets?: SheetsBridge; notes?: NotesBridge };
type ItemDialog = ItemPorts & { tasks?: TasksBridge; conversations?: ConversationBridge; onClose: () => void };

function LinkedDocument({ item, notes }: { item: LibraryItem; notes: NotesBridge }) {
  const read = useCallback(() => notes.getDocument({ id: item.id }), [notes, item.id]);
  const entry = useNotesRead({ bridge: notes, read });
  if (entry?.error) return <p role="alert">{entry.error}</p>;
  return entry?.value ? <DocumentPane bridge={notes} entry={entry.value} copy={copySource} />
    : <p role="status">Reading document…</p>;
}

function DocumentPreview({ item, library }: Pick<ItemPorts, 'item' | 'library'>) {
  const read = useCallback(() => library.request({ type: 'text', id: item.id }), [library, item.id]);
  const result = useLibraryQuery({ bridge: library, read });
  if (result?.error) return <p role="alert">{result.error}</p>;
  if (!result) return <p role="status">Reading document…</p>;
  if (!result.data) return <p className="difm-library-preview-note">Save a copy to open this file.</p>;
  return <>
    <pre className="difm-library-text">{result.data.text}</pre>
    {result.data.truncated && <p role="status">Showing an excerpt. Save a copy to read the full file.</p>}
  </>;
}

function ItemPreview({ item, library, pdf, sheets, notes }: ItemPorts) {
  if (sheets && sheetFormat(item)) return <Suspense fallback={<p role="status">Loading spreadsheet editor…</p>}>
    <SheetEditor item={item} sheets={sheets} />
  </Suspense>;
  if (item.mime === 'application/pdf') {
    return <Suspense fallback={<p role="status">Loading PDF viewer…</p>}><PdfFile id={item.id} bridge={pdf} /></Suspense>;
  }
  if (item.kind === 'video') return <LibraryVideo id={item.id} library={library} />;
  if (notes && item.source === legacyDocumentSource) return <LinkedDocument item={item} notes={notes} />;
  if (item.kind === 'image') return <MediaThumbnail item={item} library={library} />;
  return <DocumentPreview item={item} library={library} />;
}

function TagEditor({ item, library, action }: Pick<ItemPorts, 'item' | 'library'> & { action: ReturnType<typeof useLibraryAction> }) {
  const [input, setInput] = useState(item.tags.join(', '));
  const submit = () => action.run({ work: async () => {
    const tags = input.split(',').map((tag) => tag.trim()).filter(Boolean);
    if (tags.length > 20 || tags.some((tag) => tag.length > 48)) throw new Error('Use up to 20 tags with up to 48 characters each.');
    await library.request({ type: 'tags', id: item.id, tags });
    return 'Tags saved.';
  } });
  return <form className="difm-library-controls" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <label>Tags <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Separate tags with commas" maxLength={1000} /></label>
    <button className="difm-button" disabled={action.busy}>Save tags</button>
  </form>;
}

type TaskChoice = { id: string; title: string };

function AttachTask({ library, item, choices, action }: Pick<ItemDialog, 'library' | 'item'> & {
  choices: TaskChoice[]; action: ReturnType<typeof useLibraryAction>;
}) {
  const [taskId, setTaskId] = useState('');
  const attach = () => action.run({ work: async () => {
    await library.request({ type: 'link', id: item.id, link: { kind: 'task', targetId: taskId } });
    setTaskId('');
    return 'Attached to task.';
  } });
  return <form className="difm-library-controls" onSubmit={(event) => { event.preventDefault(); void attach(); }}>
    <label>Task <select value={taskId} onChange={(event) => setTaskId(event.target.value)} disabled={!choices.length}>
      <option value="">{choices.length ? 'Choose a task' : 'No available tasks'}</option>
      {choices.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
    </select></label>
    <button className="difm-button" disabled={action.busy || !taskId}>Attach to task</button>
  </form>;
}

function UsedIn({ library, links, tasks, conversations }: {
  library: LibraryBridge; links: LibraryLink[]; tasks?: TaskChoice[]; conversations?: ConversationBridge;
}) {
  const hasChats = links.some(({ kind }) => kind === 'chat');
  const read = useCallback(async () => hasChats ? conversations?.list() : undefined, [conversations, hasChats]);
  const chats = useLibraryQuery({ bridge: library, read })?.data;
  return <section className="difm-library-used-in">
    <h3>Used in</h3>
    {links.length === 0 ? <p>No references yet.</p> : <ul>
      {links.map(({ kind, targetId }) => <li key={kind + ':' + targetId}>
        {kind === 'chat' && <a href={'#/chat?conversation=' + encodeURIComponent(targetId)}>
          {chats?.find(({ id }) => id === targetId)?.title || 'Chat'}
        </a>}
        {kind === 'task' && <a href={'#/tasks?task=' + encodeURIComponent(targetId)}>
          {tasks?.find(({ id }) => id === targetId)?.title || 'Task'}
        </a>}
        {kind === 'plugin' && <span>{targetId}</span>}
      </li>)}
    </ul>}
  </section>;
}

function ItemReferences({ library, item, action, tasks, conversations }: Pick<ItemDialog, 'library' | 'item' | 'tasks' | 'conversations'> & {
  action: ReturnType<typeof useLibraryAction>;
}) {
  const readLinks = useCallback(() => library.request({ type: 'links', id: item.id }), [library, item.id]);
  const readTasks = useCallback(() => tasks?.list({}), [tasks]);
  const linked = useLibraryQuery({ bridge: library, read: readLinks });
  const { data: taskList = [], error: taskError } = useTaskQuery({ bridge: tasks, read: readTasks });
  if (!linked) return <p role="status">Loading references…</p>;
  if (linked.error) return <p role="alert">{linked.error}</p>;
  const links = linked.data ?? [];
  const attached = new Set(links.filter(({ kind }) => kind === 'task').map(({ targetId }) => targetId));
  const choices = taskList.filter(({ id }) => !attached.has(id));
  return <>
    <UsedIn library={library} links={links} tasks={taskList} conversations={conversations} />
    {tasks && <AttachTask item={item} library={library} choices={choices} action={action} />}
    {taskError && <p role="alert">{taskError}</p>}
  </>;
}

function ItemActions({ item, library, sheets, action, onClose }: Pick<ItemDialog, 'item' | 'library' | 'sheets' | 'onClose'> & {
  action: ReturnType<typeof useLibraryAction>;
}) {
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
    <button className="difm-button" disabled={action.busy} onClick={() => void save()}>{sheets && sheetFormat(item) ? 'Export original' : 'Save a copy'}</button>
    <button className="difm-button" disabled={action.busy} onClick={() => void share()}>{shared ? 'Stop sharing' : 'Share with assistant'}</button>
    {shared && <button className="difm-button" disabled={action.busy} onClick={() => void copy()}>Copy reference</button>}
    <button className="difm-button difm-library-delete" disabled={action.busy} onClick={() => void remove()}>Delete</button>
  </div>;
}

export function LibraryItemDialog({ item, library, pdf, sheets, tasks, notes, conversations, onClose }: ItemDialog) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const action = useLibraryAction();
  const [showScan, setShowScan] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const spreadsheet = sheets && sheetFormat(item);
  const classes = ['difm-library-dialog', spreadsheet && 'difm-sheet-dialog', item.mime === 'application/pdf' && 'difm-pdf-dialog'];
  return <dialog className={classes.filter(Boolean).join(' ')} ref={dialog} onClose={onClose} aria-labelledby={title}>
    <header>
      <div><h2 id={title}>{item.name}</h2><p>{item.mime} · {formatSize(item)}</p></div>
      <button className="difm-button" onClick={onClose}>Close</button>
    </header>
    <ItemPreview item={item} library={library} pdf={pdf} sheets={sheets} notes={notes} />
    {canScan(item) && <div className="difm-library-controls">
      <button className="difm-button" disabled={action.busy} onClick={() => setShowScan(true)}>Scan &amp; extract</button>
    </div>}
    {showScan && <Suspense fallback={<p role="status">Loading scan tools…</p>}>
      <ScanDialog item={item} library={library} onClose={() => setShowScan(false)} />
    </Suspense>}
    <ItemActions item={item} library={library} sheets={sheets} action={action} onClose={onClose} />
    <TagEditor item={item} library={library} action={action} />
    <ItemReferences item={item} library={library} tasks={tasks} conversations={conversations} action={action} />
    {action.status && <p role="status">{action.status}</p>}
    {action.error && <p role="alert">{action.error}</p>}
  </dialog>;
}
