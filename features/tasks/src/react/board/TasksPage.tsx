import type { TaskUi } from '../ui.ts';
import type { InventoryBridge } from '../ui.ts';
import { useTaskRoute } from './route.ts';
import { TaskListPage, taskPageSize } from './TaskListPage.tsx';
import type { TaskLibrary } from '../ui.ts';
import { useCallback, useEffect, useId, useState } from 'react';
import { todoTypeId, type ListedTaskType, type TasksBridge } from '@difm/contracts';
import { TaskControls, TaskResults } from './TaskBoard.tsx';
import type { PhoneRunsBridge } from '@difm/contracts';
import { taskHash } from '@difm/contracts';
import { PhoneRunList, PhoneRunPage } from './PhoneRuns.tsx';
import { TaskDetails } from './TaskDetails.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { TaskReferences } from './TaskReferences.tsx';
import { TrackerImport } from './TrackerImport.tsx';
import './tasks.css';

type Props = { chat?: InventoryBridge; phoneRuns?: PhoneRunsBridge; bridge: TasksBridge; library?: TaskLibrary; types: readonly ListedTaskType[]; inbox: boolean; typeId: string | undefined; };

function useTasksView({ ui, bridge, inbox: inboxPage, typeId }: Props & { ui: TaskUi }) {
  const { invoke, replacePageHash, useTaskAction, useTaskQuery } = ui;
  const { location, open } = useTaskRoute({ ui, openTask: (input) => invoke('task.open', input) });
  // All Tasks shows the Needs you tab when its route says so (#/tasks?view=needs-you).
  const inbox = inboxPage || Boolean(location.inbox);
  const navigation = useTaskAction();
  const change = (patch: Parameters<typeof open>[0]) => navigation.run({ work: async () => {
    const reset = 'typeId' in patch || 'status' in patch || 'layout' in patch || 'inbox' in patch;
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
  }, [list.data, offset, location, replacePageHash]);
  return { navigation, change, creating, setCreating, selected, selectedType, status, layout, panel, list, offset, location, inbox };
}

function TaskPageHeader({ ui, type, canCreate, stickies, onNew, onReferences }: {
  type: ListedTaskType | undefined; canCreate: boolean; stickies: boolean; onNew: () => void; onReferences: () => void;
} & { ui: TaskUi }) {
  const { IconButton, PageHeading, usePluginText, useT } = ui;
  const t = useT();
  const typeText = usePluginText(type?.i18n);
  const newLabel = type && type.id !== todoTypeId ? t('New {item}', { item: typeText(type.name) }) : t('New task');
  return <PageHeading title={type ? typeText(type.plural) : t('All Tasks')} actions={!stickies && <>
    <IconButton className="difm-button" icon="book-open-line" label={t('Reference data')} onClick={onReferences} />
    {canCreate && <IconButton className="difm-button is-primary" icon="add-line" label={newLabel} onClick={onNew} />}
  </>} />;
}

function TaskTypeNotice({ ui, types, type, inbox }: { types: readonly ListedTaskType[]; type: ListedTaskType | undefined; inbox: boolean } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const disabled = type && !type.enabled;
  if (inbox || (!disabled && types.length)) return null;
  return <p className="difm-task-notice">{disabled ? t('Enable this task type to create tasks or use its assistant tools.') : t('Install a task type to get started.')}
    {' '}<a href="#/agent-plugins">{t('Agent Plugins')}</a></p>;
}

function TaskView({ ui, useTasksViewHook = useTasksView, bridge, types, inbox: inboxPage, typeId, library, phoneRuns, chat }: Props & { ui: TaskUi; useTasksViewHook?: typeof useTasksView }) {
  const view = useTasksViewHook({ ui, bridge, types, inbox: inboxPage, typeId });
  const type = types.find(({ id }) => id === typeId);
  const filterType = types.find(({ id }) => id === view.selectedType);
  const available = types.filter(({ id, enabled }) => enabled && (!typeId || id === typeId));
  const createTypes = filterType?.enabled ? [filterType] : available;
  const close = () => view.change({ id: undefined, panel: undefined });
  if (view.selected) return <TaskDetails ui={ui} library={library} key={view.selected} id={view.selected} types={types}
    bridge={bridge} chat={chat} onClose={close} />;
  if (view.panel === 'references') return <TaskReferences ui={ui} bridge={bridge} typeId={filterType?.id} onClose={close} />;
  return <>
    <TaskWorkspace ui={ui} phoneRuns={phoneRuns} bridge={bridge} types={types} type={type} filterType={filterType} view={view}
      canCreate={Boolean(createTypes.length)} />
    {view.creating && <TaskEditor ui={ui} bridge={bridge} types={createTypes} onClose={() => view.setCreating(false)} onSave={(id) => {
      view.setCreating(false);
      view.change({ id });
    }} />}
  </>;
}

function TaskListStatus({ ui, error, loading }: { error: string; loading: boolean } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  if (error) return <p role="alert">{t(error)}</p>;
  return loading ? <p role="status">{t('Loading tasks…')}</p> : null;
}

type WorkspaceProps = Omit<Props, 'typeId'> & {
  type: ListedTaskType | undefined; filterType: ListedTaskType | undefined;
  view: ReturnType<typeof useTasksView>; canCreate: boolean;
};

/** The Needs you tab: what it lists, how runs ask before acting, and its task and phone queues. */
function NeedsYou({ ui, phones, view, children }: { phones: PhoneRunsBridge | undefined; view: WorkspaceProps['view']; children: React.ReactNode } & { ui: TaskUi }) {
  const { ActionRunModes, useT } = ui;
  const t = useT();
  return <>
    <p className="difm-task-tab-note">{t('Tasks the AI paused on: it needs your answer or OK.')}</p>
    <ActionRunModes />
    {phones ? <NeedsYouQueues ui={ui} phones={phones} view={view}>{children}</NeedsYouQueues> : children}
  </>;
}

function NeedsYouQueues({ ui, phones, view, children }: { phones: PhoneRunsBridge; view: WorkspaceProps['view']; children: React.ReactNode } & { ui: TaskUi }) {
  const { invoke, usePageHash, useT } = ui;
  const t = useT();
  const hash = usePageHash();
  const phone = new URLSearchParams(hash.split('?', 2)[1]).get('queue') === 'phone';
  const tasksHref = taskHash(view.location);
  return <>
    <nav className="difm-inbox-queues" aria-label={t('Needs you queues')}>
      <a href={tasksHref} aria-current={!phone ? 'page' : undefined}>{t('Tasks')}</a>
      {/* Phone runs have no phone client yet (owner 2026-12-09): shown greyed out with a Soon tag, not a link. */}
      <span className="difm-inbox-queue-soon" aria-disabled="true">{t('Phone runs')}<small>{t('Soon')}</small></span>
    </nav>
    {phone ? <PhoneRunList ui={ui} bridge={phones} openRun={(input) => invoke('phone.open', input)} /> : children}
  </>;
}

function activeTab({ panel, inbox }: WorkspaceProps['view']) {
  if (panel === 'stickies') return 'stickies';
  return inbox ? needsYouTab : 'tasks';
}

function TaskWorkspace({ ui, phoneRuns, bridge, types, type, filterType, view, canCreate }: Omit<WorkspaceProps, 'inbox'> & { ui: TaskUi }) {
  const { inbox } = view;
  const tabs = !view.location.typePage;
  const active = tabs ? activeTab(view) : 'tasks';
  const stickies = active === 'stickies';
  const results = <TaskListContent ui={ui} {...{ types, inbox, type, filterType, view }} />;
  const body = inbox ? <NeedsYou ui={ui} phones={phoneRuns} view={view}>{results}</NeedsYou> : results;
  return <div className="difm-page difm-task-page">
    <TaskPageHeader ui={ui} type={type} canCreate={canCreate} stickies={stickies} onNew={() => view.setCreating(true)} onReferences={() => view.change({ panel: 'references' })} />
    {!stickies && <TaskTypeNotice ui={ui} types={types} type={type} inbox={inbox} />}
    {type?.trackerImport && type.enabled && <TrackerImport ui={ui} bridge={bridge} type={type} />}
    {tabs ? <TaskWorkspaceTabs ui={ui} active={active} view={view}>{body}</TaskWorkspaceTabs> : body}
  </div>;
}

const taskTabsLabel = 'Task views';
const needsYouTab = 'needs-you';
const taskTabs = [{ id: 'tasks', label: 'Tasks' }, { id: needsYouTab, label: 'Needs you' }, { id: 'stickies', label: 'Stickies' }];

function TaskWorkspaceTabs({ ui, active, view, children }: {
  ui: TaskUi; active: string; view: WorkspaceProps['view']; children: React.ReactNode;
}) {
  const { TabBar, TabPanel, StickiesBoard } = ui;
  const group = useId();
  const stickies = active === 'stickies';
  return <>
    <TabBar tabs={taskTabs} active={active} group={group} label={taskTabsLabel} select={(id) => {
      if (id !== active) view.change({ inbox: id === needsYouTab, panel: id === 'stickies' ? 'stickies' : undefined, stickyId: undefined });
    }} />
    {stickies && view.navigation.error && <TaskListStatus ui={ui} error={view.navigation.error} loading={false} />}
    <TabPanel group={group} active={active}>{stickies ? <StickiesBoard focusId={view.location.stickyId} /> : children}</TabPanel>
  </>;
}

function TaskListContent({ ui, types, inbox, type, filterType, view }: Pick<WorkspaceProps, 'types' | 'inbox' | 'type' | 'filterType' | 'view'> & { ui: TaskUi }) {
  const { status = '', layout, selectedType = '', list, change } = view;
  const selectionKey = JSON.stringify([selectedType, status, layout]);
  const rows = list.data ?? (layout !== 'board' && !list.error ? list.previousData : undefined);
  return <section className="difm-task-list-section">
    <TaskControls ui={ui} types={types} currentType={type} inbox={inbox} typeId={selectedType} status={status} board={layout === 'board'}
      onType={(id) => change({ typeId: id || undefined })} onStatus={(status) => change({ status })}
      onBoard={(board) => change({ layout: board ? 'board' : 'list' })} />
    <TaskListStatus ui={ui} error={view.navigation.error || list.error} loading={!rows} />
    {rows && <TaskPageResults ui={ui} key={selectionKey} view={view} rows={rows} types={types} inbox={inbox} type={filterType} />}
  </section>;
}

function TaskPageResults({ ui, view, rows, ...props }: Pick<Parameters<typeof TaskResults>[0], 'rows' | 'inbox' | 'types' | 'type'> & {
  view: ReturnType<typeof useTasksView>;
} & { ui: TaskUi }) {
  const options = { ...props, status: view.status ?? '', onSelect: (id: string) => view.change({ id }) };
  if (view.layout === 'board') return <TaskResults ui={ui} {...options} board rows={rows} />;
  const visible = rows.slice(0, taskPageSize);
  const loading = !view.list.data;
  return <TaskListPage ui={ui} offset={view.offset} count={loading ? undefined : visible.length} more={rows.length > taskPageSize} goTo={(offset) => view.change({ offset })}>
    {!loading && <TaskResults ui={ui} {...options} board={false} rows={visible} />}
  </TaskListPage>;
}

export function TasksPage({ ui, bridge, ...props }: Omit<Props, 'bridge'> & { bridge: TasksBridge | undefined } & { ui: TaskUi }) {
  const { EmptyState, useNotificationParameter, useT } = ui;
  const t = useT();
  const phoneRun = useNotificationParameter({ key: 'phoneRun' });
  if (props.phoneRuns && phoneRun && !props.typeId) return <PhoneRunPage ui={ui} key={phoneRun} bridge={props.phoneRuns} id={phoneRun} />;
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in the desktop app to manage tasks')} /></div>;
  return <TaskView ui={ui} bridge={bridge} {...props} />;
}
