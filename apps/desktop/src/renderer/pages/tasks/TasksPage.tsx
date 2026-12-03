import { TaskListPage, taskPageSize } from '../../../features/first-call/renderer/index.ts';
import { ActionRunModes } from '../action-modes/ActionModeViews.tsx';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import type { LibrarySurface } from '../library/library-state.ts';
import { useCallback, useEffect, useState } from 'react';
import { taskStatus, type ListedTaskType, type TasksBridge } from '../../../contracts/tasks.ts';
import { Glyph } from '../../components/ShellChrome.tsx';
import { useRecordId } from '../notes/shared.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { useNotificationParameter } from '../notifications/notification-location.ts';
import { TaskControls, TaskResults } from './TaskBoard.tsx';
import type { PhoneRunsBridge } from '../../../contracts/phone-runs.ts';
import { PhoneRunList, PhoneRunPage } from './PhoneRuns.tsx';
import { TaskDetails } from './TaskDetails.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { TaskReferences } from './TaskReferences.tsx';
import { TrackerImport } from './TrackerImport.tsx';
import { useTaskQuery } from './task-query.ts';
import './tasks.css';

type Props = { phoneRuns?: PhoneRunsBridge; bridge: TasksBridge; library?: LibrarySurface; types: readonly ListedTaskType[]; inbox: boolean; typeId: string | undefined; linkedTask?: string };

function useTasksView({ bridge, inbox, typeId, linkedTask }: Props) {
  const [status, setStatus] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [board, setBoard] = useState(false);
  const noteTask = useRecordId({ route: 'tasks' });
  const linked = linkedTask ?? noteTask;
  const [local, selectLocal] = useState<string>();
  const selected = linked ?? local;
  const setSelected = (id: string | undefined) => {
    if (!id && linked) location.hash = '#/tasks';
    selectLocal(id);
  };
  const [mode, setMode] = useState<'new' | 'references'>();
  const selectedType = typeId ?? typeFilter;
  const paging = useTaskPages(bridge, { inbox, selectedType, status, board });
  return { status, setStatus, typeFilter, setTypeFilter, board, setBoard, selected, setSelected, mode, setMode, selectedType, ...paging };
}

function useTaskPages(bridge: TasksBridge, { inbox, selectedType, status, board }: {
  inbox: boolean; selectedType?: string; status: string; board: boolean;
}) {
  const filterKey = JSON.stringify([inbox, selectedType, status, board]);
  const [page, setPage] = useState({ filterKey, offset: 0 });
  const offset = page.filterKey === filterKey ? page.offset : 0;
  const goTo = useCallback((offset: number) => setPage({ filterKey, offset }), [filterKey]);
  const read = useCallback(() => {
    const parsed = taskStatus.safeParse(status);
    return bridge.list({ inbox, typeId: selectedType, status: parsed.data,
      ...(board ? {} : { limit: taskPageSize + 1, offset }),
    });
  }, [bridge, inbox, selectedType, status, board, offset]);
  const list = useTaskQuery({ bridge, read });
  useEffect(() => {
    if (list.data?.length === 0 && offset > 0) goTo(offset - taskPageSize);
  }, [list.data, offset, goTo]);
  return { list, offset, goTo };

}

function TaskPageHeader({ inbox, type, canCreate, onNew, onReferences }: {
  inbox: boolean; type: ListedTaskType | undefined; canCreate: boolean; onNew: () => void; onReferences: () => void;
}) {
  const t = useT();
  const typeText = usePluginText(type?.i18n);
  if (inbox) return <PageHeading title={t('Inbox')} description={t('Tasks that need your attention.')} />;
  return <PageHeading title={type ? typeText(type.plural) : t('All Tasks')} actions={<>
    <button type="button" className="difm-button" onClick={onReferences}>{t('Reference data')}</button>
    {canCreate && <button type="button" className="difm-button is-primary" onClick={onNew}>
      <Glyph name="add-line" /> {' '}{t('New task')}
    </button>}
  </>} />;
}

function TaskTypeNotice({ types, type, inbox }: { types: readonly ListedTaskType[]; type: ListedTaskType | undefined; inbox: boolean }) {
  const t = useT();
  const disabled = type && !type.enabled;
  if (inbox || (!disabled && types.length)) return null;
  return <p className="difm-task-notice">{disabled ? t('Enable this task type to create tasks or use its assistant tools.') : t('Install a task type to get started.')}
    {' '}<a href="#/agent-plugins">{t('Agent Plugins')}</a></p>;
}

function TaskView({ bridge, types, inbox, typeId, library, linkedTask, phoneRuns }: Props) {
  const view = useTasksView({ bridge, types, inbox, typeId, linkedTask });
  const type = types.find(({ id }) => id === typeId);
  const filterType = types.find(({ id }) => id === view.selectedType);
  const available = types.filter(({ id, enabled }) => enabled && (!typeId || id === typeId));
  const createTypes = filterType?.enabled ? [filterType] : available;
  const closeMode = () => view.setMode(undefined);
  const closeDetail = () => {
    if (linkedTask) window.location.hash = window.location.hash.split('?')[0] ?? '';
    view.setSelected(undefined);
  };
  if (view.selected) return <TaskDetails library={library} key={view.selected} id={view.selected} types={types} bridge={bridge} onClose={closeDetail} />;
  if (view.mode === 'references') return <TaskReferences bridge={bridge} typeId={filterType?.id} onClose={closeMode} />;
  return <>
    <TaskWorkspace phoneRuns={phoneRuns} bridge={bridge} types={types} inbox={inbox} type={type} filterType={filterType} view={view}
      canCreate={Boolean(createTypes.length)} />
    {view.mode === 'new' && <TaskEditor bridge={bridge} types={createTypes} onClose={closeMode} onSave={(id) => {
      closeMode();
      view.setSelected(id);
    }} />}
  </>;
}

function TaskWorkspace({ phoneRuns, bridge, types, inbox, type, filterType, view, canCreate }: Omit<Props, 'typeId'> & {
  type: ListedTaskType | undefined; filterType: ListedTaskType | undefined;
  view: ReturnType<typeof useTasksView>; canCreate: boolean;
}) {
  const t = useT();
  return <div className="difm-page difm-task-page">
    <TaskPageHeader inbox={inbox} type={type} canCreate={canCreate} onNew={() => view.setMode('new')} onReferences={() => view.setMode('references')} />
    {inbox && <ActionRunModes />}
    {inbox && phoneRuns && <PhoneRunList bridge={phoneRuns} />}
    <TaskTypeNotice types={types} type={type} inbox={inbox} />
    {type?.trackerImport && type.enabled && <TrackerImport bridge={bridge} type={type} />}
    <TaskControls types={types} currentType={type} inbox={inbox} typeId={view.typeFilter} status={view.status} board={view.board}
      onType={view.setTypeFilter} onStatus={view.setStatus} onBoard={view.setBoard} />
    {view.list.error && <p role="alert">{t(view.list.error)}</p>}
    {view.list.data ? <TaskPageResults view={view} rows={view.list.data} types={types} inbox={inbox} type={filterType} />
      : !view.list.error && <p role="status">{t('Loading tasks…')}</p>}
  </div>;
}

function TaskPageResults({ view, rows, ...props }: Pick<Parameters<typeof TaskResults>[0], 'rows' | 'inbox' | 'types' | 'type'> & {
  view: ReturnType<typeof useTasksView>;
}) {
  const options = { ...props, status: view.status, onSelect: view.setSelected };
  if (view.board) return <TaskResults {...options} board rows={rows} />;
  const visible = rows.slice(0, taskPageSize);
  return <TaskListPage offset={view.offset} count={visible.length} more={rows.length > taskPageSize} goTo={view.goTo}>
    <TaskResults {...options} board={false} rows={visible} />
  </TaskListPage>;
}

export function TasksPage({ bridge, ...props }: Omit<Props, 'bridge' | 'linkedTask'> & { bridge: TasksBridge | undefined }) {
  const t = useT();
  const linkedTask = useNotificationParameter({ key: 'task' });
  const phoneRun = useNotificationParameter({ key: 'phoneRun' });
  if (props.inbox && props.phoneRuns && phoneRun) return <PhoneRunPage key={phoneRun} bridge={props.phoneRuns} id={phoneRun} />;
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to manage tasks')} /></div>;
  return <TaskView key={linkedTask} bridge={bridge} linkedTask={linkedTask} {...props} />;
}
