import type { FilesUi } from './ui.js';
import type { LibraryItem, LibraryLink } from '@difm/contracts';
import { useT } from '@jini-ai/ui';
import { lazy, Suspense, useCallback, useState } from 'react';
import type { ConversationBridge } from '@difm/contracts';
import type { LibraryBridge, LibraryViewActions } from '../library-state.js';
import type { MediaEditState, MediaPreviewChange } from '@difm/contracts';
import { canScan } from '@difm/contracts';
import type { TasksBridge } from '@difm/contracts';
import { useBlobUrl } from '../MediaPreview.js';
import { useLibraryAction, useLibraryQuery } from '../library-state.js';

const ScanDialog = lazy(() => import('../ocr/ScanDialog.js').then(({ ScanDialog }) => ({ default: ScanDialog })));
type ItemPorts = { item: LibraryItem; library: LibraryBridge; actions: LibraryViewActions };
type ReferencePorts = ItemPorts & { ui: FilesUi; tasks?: TasksBridge; conversations?: ConversationBridge };

type TaskChoice = { id: string; title: string };

function AttachTask({ useTHook = useT, actions, item, choices, action }: Pick<ItemPorts, 'actions' | 'item'> & {
  choices: TaskChoice[]; action: ReturnType<typeof useLibraryAction>;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  const [taskId, setTaskId] = useState('');
  const attach = () => action.run({ work: async () => {
    await actions.run({ type: 'link', id: item.id, link: { kind: 'task', targetId: taskId } });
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

function UsedIn({ useTHook = useT, useLibraryQueryHook = useLibraryQuery, library, links, tasks, conversations }: {
  library: LibraryBridge; links: LibraryLink[]; tasks?: TaskChoice[]; conversations?: ConversationBridge;
} & { useTHook?: typeof useT; useLibraryQueryHook?: typeof useLibraryQuery }) {
  const t = useTHook();
  const hasChats = links.some(({ kind }) => kind === 'chat');
  const read = useCallback(async () => hasChats ? conversations?.list() : undefined, [conversations, hasChats]);
  const chats = useLibraryQueryHook({ bridge: library, read })?.data;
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

export function ItemReferences({ useTHook = useT, useLibraryQueryHook = useLibraryQuery, library, actions, item, action, tasks, conversations, ui }: ReferencePorts & {
  action: ReturnType<typeof useLibraryAction>;
} & { useTHook?: typeof useT; useLibraryQueryHook?: typeof useLibraryQuery }) {
  const t = useTHook();
  const readLinks = useCallback(() => library.request({ type: 'links', id: item.id }), [library, item.id]);
  const readTasks = useCallback(() => tasks?.list({}), [tasks]);
  const linked = useLibraryQueryHook({ bridge: library, read: readLinks });
  const { data: taskList = [], error: taskError } = ui.useTaskChoices({ bridge: tasks, read: readTasks });
  if (!linked) return <p role="status">{t('Loading references…')}</p>;
  if (linked.error) return <p role="alert">{t(linked.error)}</p>;
  const links = linked.data ?? [];
  const attached = new Set(links.filter(({ kind }) => kind === 'task').map(({ targetId }) => targetId));
  const choices = taskList.filter(({ id }) => !attached.has(id));
  return <>
    <UsedIn library={library} links={links} tasks={taskList} conversations={conversations} />
    {tasks && <AttachTask item={item} actions={actions} choices={choices} action={action} />}
    {taskError && <p role="alert">{t(taskError)}</p>}
  </>;
}

function ImageProposal({ useTHook = useT, useBlobUrlHook = useBlobUrl, preview, review, busy }: { preview: MediaPreviewChange; review: (previewId: string, accept: boolean) => void; busy: boolean } & { useTHook?: typeof useT; useBlobUrlHook?: typeof useBlobUrl }) {
  const t = useTHook();
  const url = useBlobUrlHook({ bytes: preview.thumbnail });
  const { name, operation, previewId, width, height } = preview;
  return <section className="difm-media-proposal" aria-label={t('Image edit preview')}>
    <h3>{t('Image edit preview')}</h3><p>{name} · {operation}{width ? t(' · {width} × {height} px', { width, height: height ?? 0 }) : ''}</p>
    {operation === 'tag' && <p>{preview.tags.join(', ')}</p>}
    {url && <img src={url} alt={t('Proposed image')} />}
    <div className="difm-library-controls">
      <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => review(previewId, true)}>{t('Apply image edit')}</button>
      <button type="button" className="difm-button" disabled={busy} onClick={() => review(previewId, false)}>{t('Dismiss preview')}</button>
    </div>
  </section>;
}

export function ImageReview({ useTHook = useT, useLibraryQueryHook = useLibraryQuery, useLibraryActionHook = useLibraryAction, item, library, actions }: ItemPorts & { useTHook?: typeof useT; useLibraryQueryHook?: typeof useLibraryQuery; useLibraryActionHook?: typeof useLibraryAction }) {
  const t = useTHook();
  const id = item.id;
  const read = useCallback(() => library.request({ type: 'mediaState', id }), [library, id]);
  const state = useLibraryQueryHook({ bridge: library, read });
  const action = useLibraryActionHook();
  const { data, error } = state ?? {};
  const review = (previewId: string, accept: boolean) => action.run({ work: async () => {
    await actions.run({ type: 'mediaReview', id, previewId, accept });
    return accept ? 'Image edit applied.' : 'Preview dismissed.';
  } });
  const undo = (revision: string) => action.run({ work: async () => {
    await actions.run({ type: 'mediaUndo', id, revision });
    return 'Image edit undone.';
  } });
  const issue = action.error || error;
  return <div className="difm-media-review">
    {data && <ImageReviewState state={data} action={action} review={(previewId, accept) => { void review(previewId, accept); }} undo={(revision) => { void undo(revision); }} />}
    {action.status && <p role="status">{t(action.status)}</p>}
    {issue && <p role="alert">{t(issue)}</p>}
  </div>;
}

function ImageReviewState({ useTHook = useT, state, action, review, undo }: {
  state: MediaEditState; action: ReturnType<typeof useLibraryAction>;
  review: (previewId: string, accept: boolean) => void; undo: (revision: string) => void;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  return <>
    {state.width && <p>{state.width} × {state.height} {t('px')}</p>}
    {state.preview && <ImageProposal preview={state.preview} review={review} busy={action.busy} />}
    {state.canUndo && <button type="button" className="difm-button" disabled={action.busy} onClick={() => undo(state.revision)}>{t('Undo image edit')}</button>}
  </>;
}

export function ScanControls({ useTHook = useT, item, library, actions, action, ui }: ItemPorts & { action: ReturnType<typeof useLibraryAction>; ui: FilesUi } & { useTHook?: typeof useT }) {
  const { IconButton } = ui;
  const t = useTHook();
  const [showScan, setShowScan] = useState(false);
  if (!canScan(item)) return null;
  return <>
    <IconButton icon="scan-2-line" label={t('Scan & extract')} disabled={action.busy} onClick={() => setShowScan(true)} />
    {showScan && <Suspense fallback={<p role="status">{t('Loading scan tools…')}</p>}>
      <ScanDialog Dialog={ui.ScanDialog} item={item} library={library} actions={actions} onClose={() => setShowScan(false)} />
    </Suspense>}
  </>;
}
