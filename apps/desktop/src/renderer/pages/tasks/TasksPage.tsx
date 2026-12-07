import type { ChatBridge } from '../../../contracts/bridge.ts';
import { useTaskRoute } from '../../../features/tasks-run/renderer/index.ts';
import { invoke } from '../../bridge.ts';
import { replacePageHash } from '../../page-history.ts';
import { TaskListPage, taskPageSize } from '../../../features/first-call/renderer/index.ts';
import { ActionRunModes } from '../action-modes/ActionModeViews.tsx';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import type { LibrarySurface } from '../library/library-state.ts';
import { useCallback, useEffect, useId, useState } from 'react';
import type { ListedTaskType, TasksBridge } from '../../../contracts/tasks.ts';
import { TabBar, TabPanel } from '../../components/SectionTabs.tsx';
import { StickiesBoard } from '../stickies/StickiesBoard.tsx';
import { IconButton } from '../../components/ShellChrome.tsx';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { useNotificationParameter } from '../notifications/notification-location.ts';
import { TaskControls, TaskResults } from './TaskBoard.tsx';
import { phoneQueueHash, type PhoneRunsBridge } from '../../../contracts/phone-runs.ts';
import { usePageHash } from '../notes/shared.ts';
import { taskHash } from '../../../features/tasks-run/contracts/index.ts';
import { PhoneRunList, PhoneRunPage } from './PhoneRuns.tsx';
import { TaskDetails } from './TaskDetails.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { TaskReferences } from './TaskReferences.tsx';
import { TrackerImport } from './TrackerImport.tsx';
import { useTaskAction, useTaskQuery } from './task-query.ts';
import './tasks.css';

type Props = { chat?: ChatBridge; phoneRuns?: PhoneRunsBridge; bridge: TasksBridge; library?: LibrarySurface; types: readonly ListedTaskType[]; inbox: boolean; typeId: string | undefined; };

function useTasksView({ bridge, inbox, typeId }: Props) {
  const { location, open } = useTaskRoute((input) => invoke('task.open', input));
  const navigation = useTaskAction();
  const change = (patch: Parameters<typeof open>[0]) => navigation.run({ work: async () => {
    const reset = 'typeId' in patch || 'status' in patch || 'layout' in patch;
    await open({ inbox, ...(reset && { offset: undefined }), ...patch });
  } });
  const [creating, setCreating] = useState(false);
  const selectedType = typeId ?? location.typeId;
  const { id: selected, status, layout, panel } = location;
  const board = layout === 'board';
  const offset = location.offset ?? 0;
  const read = useCallback(() => panel === 'stickies' && !inbox && !typeId ? undefined : bridge.list({ inbox, typeId: selectedType, status,
    ...(board ? {} : { limit: taskPageSize + 1, offset }),
  }), [bridge, inbox, selectedType, status, board, offset, panel, typeId]);
  const list = useTaskQuery({ bridge, read });
  useEffect(() => {
    if (list.data?.length === 0 && offset > 0) replacePageHash(taskHash({ ...location, offset: undefined }));
  }, [list.data, offset, location]);
  return { navigation, change, creating, setCreating, selected, selectedType, status, layout, panel, list, offset, location };
}

function TaskPageHeader({ inbox, type, canCreate, stickies, onNew, onReferences }: {
  inbox: boolean; type: ListedTaskType | undefined; canCreate: boolean; stickies: boolean; onNew: () => void; onReferences: () => void;
}) {
  const t = useT();
  const typeText = usePluginText(type?.i18n);
  if (inbox) return <PageHeading title={t('Inbox')} description={t('Tasks that need your attention.')} />;
  return <PageHeading title={type ? typeText(type.plural) : t('All Tasks')} actions={!stickies && <>
    <IconButton className="difm-button" icon="book-open-line" label={t('Reference data')} onClick={onReferences} />
    {canCreate && <IconButton className="difm-button is-primary" icon="add-line" label={t('New task')} onClick={onNew} />}
  </>} />;
}

function TaskTypeNotice({ types, type, inbox }: { types: readonly ListedTaskType[]; type: ListedTaskType | undefined; inbox: boolean }) {
  const t = useT();
  const disabled = type && !type.enabled;
  if (inbox || (!disabled && types.length)) return null;
  return <p className="difm-task-notice">{disabled ? t('Enable this task type to create tasks or use its assistant tools.') : t('Install a task type to get started.')}
    {' '}<a href="#/agent-plugins">{t('Agent Plugins')}</a></p>;
}

function TaskView({ bridge, types, inbox, typeId, library, phoneRuns, chat }: Props) {
  const view = useTasksView({ bridge, types, inbox, typeId });
  const type = types.find(({ id }) => id === typeId);
  const filterType = types.find(({ id }) => id === view.selectedType);
  const available = types.filter(({ id, enabled }) => enabled && (!typeId || id === typeId));
  const createTypes = filterType?.enabled ? [filterType] : available;
  const close = () => view.change({ id: undefined, panel: undefined });
  if (view.selected) return <TaskDetails library={library} key={view.selected} id={view.selected} types={types}
    bridge={bridge} chat={chat} onClose={close} />;
  if (view.panel === 'references') return <TaskReferences bridge={bridge} typeId={filterType?.id} onClose={close} />;
  return <>
    <TaskWorkspace phoneRuns={phoneRuns} bridge={bridge} types={types} inbox={inbox} type={type} filterType={filterType} view={view}
      canCreate={Boolean(createTypes.length)} />
    {view.creating && <TaskEditor bridge={bridge} types={createTypes} onClose={() => view.setCreating(false)} onSave={(id) => {
      view.setCreating(false);
      view.change({ id });
    }} />}
  </>;
}

function TaskListStatus({ error, loading }: { error: string; loading: boolean }) {
  const t = useT();
  if (error) return <p role="alert">{t(error)}</p>;
  return loading ? <p role="status">{t('Loading tasks…')}</p> : null;
}

type WorkspaceProps = Omit<Props, 'typeId'> & {
  type: ListedTaskType | undefined; filterType: ListedTaskType | undefined;
  view: ReturnType<typeof useTasksView>; canCreate: boolean;
};

function InboxQueues({ phones, view, children }: { phones: PhoneRunsBridge; view: WorkspaceProps['view']; children: React.ReactNode }) {
  const t = useT();
  const hash = usePageHash();
  const phone = new URLSearchParams(hash.split('?', 2)[1]).get('queue') === 'phone';
  const tasksHref = taskHash(view.location);
  const phoneHref = tasksHref.includes('?') ? tasksHref + '&queue=phone' : phoneQueueHash;
  return <>
    <nav className="difm-inbox-queues" aria-label={t('Inbox queues')}>
      <a href={tasksHref} aria-current={!phone ? 'page' : undefined}>{t('Tasks')}</a>
      <a href={phoneHref} aria-current={phone ? 'page' : undefined}>{t('Phone runs')}</a>
    </nav>
    {phone ? <PhoneRunList bridge={phones} openRun={(input) => invoke('phone.open', input)} /> : children}
  </>;
}

const taskTabsLabel = 'Task views';
const taskTabs = [{ id: 'tasks', label: 'Tasks' }, { id: 'stickies', label: 'Stickies' }];

function TaskWorkspace({ phoneRuns, bridge, types, inbox, type, filterType, view, canCreate }: WorkspaceProps) {
  const tabs = !inbox && !view.location.typePage;
  const stickies = view.panel === 'stickies';
  const results = <TaskListContent {...{ types, inbox, type, filterType, view }} />;
  return <div className="difm-page difm-task-page">
    <TaskPageHeader inbox={inbox} type={type} canCreate={canCreate} stickies={stickies} onNew={() => view.setCreating(true)} onReferences={() => view.change({ panel: 'references' })} />
    {!stickies && <TaskTypeNotice types={types} type={type} inbox={inbox} />}
    <TaskWorkspaceExtras {...{ type, bridge, inbox }} />
    {tabs ? <TaskWorkspaceTabs active={stickies ? 'stickies' : 'tasks'} view={view}>{results}</TaskWorkspaceTabs>
      : inbox && phoneRuns ? <InboxQueues phones={phoneRuns} view={view}>{results}</InboxQueues> : results}
  </div>;
}

function TaskWorkspaceExtras({ type, bridge, inbox }: Pick<WorkspaceProps, 'type' | 'bridge' | 'inbox'>) {
  return <>
    {type?.trackerImport && type.enabled && <TrackerImport bridge={bridge} type={type} />}
    {inbox && <ActionRunModes />}
  </>;
}

function TaskWorkspaceTabs({ active, view, children }: {
  active: string; view: WorkspaceProps['view']; children: React.ReactNode;
}) {
  const group = useId();
  const stickies = active === 'stickies';
  return <>
    <TabBar tabs={taskTabs} active={active} group={group} label={taskTabsLabel} select={(id) => {
      if (id !== active) view.change({ panel: id === 'stickies' ? 'stickies' : undefined, stickyId: undefined });
    }} />
    {stickies && view.navigation.error && <TaskListStatus error={view.navigation.error} loading={false} />}
    <TabPanel group={group} active={active}>{stickies ? <StickiesBoard focusId={view.location.stickyId} /> : children}</TabPanel>
  </>;
}

function TaskListContent({ types, inbox, type, filterType, view }: Pick<WorkspaceProps, 'types' | 'inbox' | 'type' | 'filterType' | 'view'>) {
  const { status = '', layout, selectedType = '', list, change } = view;
  const selectionKey = JSON.stringify([selectedType, status, layout]);
  const rows = list.data ?? (layout !== 'board' && !list.error ? list.previousData : undefined);
  return <section className="difm-task-list-section">
    <TaskControls types={types} currentType={type} inbox={inbox} typeId={selectedType} status={status} board={layout === 'board'}
      onType={(id) => change({ typeId: id || undefined })} onStatus={(status) => change({ status })}
      onBoard={(board) => change({ layout: board ? 'board' : 'list' })} />
    <TaskListStatus error={view.navigation.error || list.error} loading={!rows} />
    {rows && <TaskPageResults key={selectionKey} view={view} rows={rows} types={types} inbox={inbox} type={filterType} />}
  </section>;
}

function TaskPageResults({ view, rows, ...props }: Pick<Parameters<typeof TaskResults>[0], 'rows' | 'inbox' | 'types' | 'type'> & {
  view: ReturnType<typeof useTasksView>;
}) {
  const options = { ...props, status: view.status ?? '', onSelect: (id: string) => view.change({ id }) };
  if (view.layout === 'board') return <TaskResults {...options} board rows={rows} />;
  const visible = rows.slice(0, taskPageSize);
  const loading = !view.list.data;
  return <TaskListPage offset={view.offset} count={loading ? undefined : visible.length} more={rows.length > taskPageSize} goTo={(offset) => view.change({ offset })}>
    {!loading && <TaskResults {...options} board={false} rows={visible} />}
  </TaskListPage>;
}

export function TasksPage({ bridge, ...props }: Omit<Props, 'bridge'> & { bridge: TasksBridge | undefined }) {
  const t = useT();
  const phoneRun = useNotificationParameter({ key: 'phoneRun' });
  if (props.inbox && props.phoneRuns && phoneRun) return <PhoneRunPage key={phoneRun} bridge={props.phoneRuns} id={phoneRun} />;
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to manage tasks')} /></div>;
  return <TaskView bridge={bridge} {...props} />;
}
