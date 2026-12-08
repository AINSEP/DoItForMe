import { libraryViewActions } from '../../../renderer/shared/library-ui.ts';
import { WorkspaceDialog } from '../../../renderer/shared/WorkspaceDialog.tsx';
import type { LibraryItem, LibraryLink } from '@difm/library-media';
import { useT } from '@jini-ai/ui';
import { lazy, Suspense, useCallback, useState } from 'react';
import type { ConversationBridge } from '../../../contracts/bridge.ts';
import type { LibraryBridge } from '../../../contracts/library.ts';
import type { MediaEditState, MediaPreviewChange } from '../../../contracts/media-edits.ts';
import { canScan } from '../../../contracts/ocr.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import { IconButton } from '../../../renderer/shared/IconButton.tsx';
import { useBlobUrl } from '@difm/library-media/react';
import { useLibraryAction, useLibraryQuery } from '@difm/library-media/react';
import { useTaskQuery } from '../../../renderer/shared/task-query.ts';

const ScanDialog = lazy(() => import('@difm/library-media/react').then(({ ScanDialog }) => ({ default: ScanDialog })));
type ItemPorts = { item: LibraryItem; library: LibraryBridge };
type ReferencePorts = ItemPorts & { tasks?: TasksBridge; conversations?: ConversationBridge };

type TaskChoice = { id: string; title: string };

function AttachTask({ library, item, choices, action }: ItemPorts & {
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

export function ItemReferences({ library, item, action, tasks, conversations }: ReferencePorts & {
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

export function ImageReview({ item, library }: Pick<ItemPorts, 'item' | 'library'>) {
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
  state: MediaEditState; action: ReturnType<typeof useLibraryAction>;
  review: (token: string, accept: boolean) => void; undo: (revision: string) => void;
}) {
  const t = useT();
  return <>
    {state.width && <p>{state.width} × {state.height} {t('px')}</p>}
    {state.preview && <ImageProposal preview={state.preview} review={review} busy={action.busy} />}
    {state.canUndo && <button type="button" className="difm-button" disabled={action.busy} onClick={() => undo(state.revision)}>{t('Undo image edit')}</button>}
  </>;
}

export function ScanControls({ item, library, action }: Pick<ItemPorts, 'item' | 'library'> & { action: ReturnType<typeof useLibraryAction> }) {
  const t = useT();
  const [showScan, setShowScan] = useState(false);
  if (!canScan(item)) return null;
  return <>
    <IconButton icon="scan-2-line" label={t('Scan & extract')} disabled={action.busy} onClick={() => setShowScan(true)} />
    {showScan && <Suspense fallback={<p role="status">{t('Loading scan tools…')}</p>}>
      <ScanDialog Dialog={WorkspaceDialog} item={item} library={library} actions={libraryViewActions(library)} onClose={() => setShowScan(false)} />
    </Suspense>}
  </>;
}
