import { lazy, Suspense } from 'react';
import { useT } from '@jini-ai/ui';
import { calendarUi } from '../composition/calendar-ui.ts';
import { loadCalendarPage } from '../composition/calendar-loader.ts';
import { dashboardPage } from '../../contracts/dashboard.ts';
import { Dashboard } from '../composition/admin-dashboard.tsx';
import type { RendererSlots } from '../composition/slots.ts';
import type { ListedTaskType, TasksBridge } from '../../contracts/tasks.ts';
import type { PdfBridge } from '../../contracts/pdf.ts';
import type { NotesBridge } from '../../contracts/notes.ts';
import { renderNoteWorkspace } from '../pages/notes/workspace-routes.tsx';
import type { MemoryBridge } from '../../contracts/memory.ts';
import { MemoryPage } from '../composition/chat.tsx';
import { LearningPage } from '../composition/learning.tsx';
import { LEARNING_PANEL_ID, MEMORY_PANEL_ID, PDFS_PANEL_ID, LIBRARY_PANEL_ID, MEDIA_PANEL_ID, SCHEDULES_PANEL_ID, type DifmPanel } from '@difm/contracts';
import type { LibraryBridge } from '../../contracts/library.ts';
import type { SchedulesBridge } from '../../contracts/schedules.ts';
import type { ActivityBridge } from '../../contracts/activity.ts';
import type { ChatBridge, DifmBridge } from '../../contracts/bridge.ts';
import { AdminPresentation } from '../composition/admin-presentation.tsx';
import { PagePlaceholder } from '../components/PagePlaceholder.tsx';
import { AgentPlugins, Plugins, Skills, Connectors, Integrations } from '../composition/extensions.tsx';
import { Activity, Trash, TrashSettings } from '../composition/admin-pages.tsx';
import { Settings, type SettingsProps } from '../composition/admin-settings.tsx';
import { Secrets } from '../composition/vault-ui.tsx';
import { TasksRoute as TasksPage } from '../composition/tasks.tsx';

const pages = { activity: Activity, plugins: Plugins, 'agent-plugins': AgentPlugins, skills: Skills, connectors: Connectors, integrations: Integrations, secrets: Secrets } as const;

const Playground = lazy(() => import('../composition/playground.tsx').then(({ Playground }) => ({ default: Playground })));
const Observability = lazy(() => import('../composition/observability.tsx'));

const CalendarPage = loadCalendarPage ? lazy(loadCalendarPage) : undefined;
const SchedulesPage = lazy(() => import('../composition/tasks-schedules.tsx'));

const LibraryPage = lazy(() => import('../composition/library.tsx'));
const PdfsPage = lazy(() => import('../composition/documents.tsx').then(({ PdfsPage }) => ({ default: PdfsPage })));

function renderLocalFilePage({ panel, pdf, library, t }: {
  panel: DifmPanel; pdf?: PdfBridge; library?: LibraryBridge; t: ReturnType<typeof useT>;
}) {
  if (panel.id === PDFS_PANEL_ID && library && pdf) return <AdminPresentation>
    <Suspense fallback={<p role="status">{t('Loading PDFs…')}</p>}><PdfsPage library={library} pdf={pdf} /></Suspense>
  </AdminPresentation>;
  if ((panel.id === LIBRARY_PANEL_ID || panel.id === MEDIA_PANEL_ID) && library && pdf) return <AdminPresentation>
    <Suspense fallback={<p role="status">{t('Loading Library…')}</p>}>
      <LibraryPage library={library} />
    </Suspense>
  </AdminPresentation>;
}

function renderCalendar({ calendar, tasks, schedules, t }: {
  calendar?: DifmBridge['calendar']; tasks?: TasksBridge; schedules?: SchedulesBridge; t: ReturnType<typeof useT>;
}) {
  if (!calendar || !CalendarPage) return;
  return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading calendar…')}</p>}>
    <CalendarPage ui={calendarUi} bridge={calendar} onTasksChanged={tasks?.onChanged} onSchedulesChanged={schedules?.onChanged} />
  </Suspense></AdminPresentation>;
}

function renderWorkPage({ panel, notes, memory, schedules, calendar, tasks, chat, t }: {
  panel: DifmPanel; calendar?: DifmBridge['calendar']; tasks?: TasksBridge; notes?: NotesBridge; memory?: MemoryBridge; schedules?: SchedulesBridge; chat?: ChatBridge; t: ReturnType<typeof useT>;
}) {
  if (panel.id === 'calendar') return renderCalendar({ calendar, tasks, schedules, t });
  const notesPage = renderNoteWorkspace({ id: panel.id, bridge: notes });
  if (notesPage) return notesPage;
  if (panel.id === MEMORY_PANEL_ID) return <AdminPresentation>
    <Suspense fallback={<p role="status">{t('Loading memory…')}</p>}><MemoryPage bridge={memory} history={chat?.history} /></Suspense>
  </AdminPresentation>;
  if (panel.id === LEARNING_PANEL_ID) return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading…')}</p>}><LearningPage memory={memory} /></Suspense></AdminPresentation>;
  if (panel.id === SCHEDULES_PANEL_ID && schedules) return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading schedules…')}</p>}><SchedulesPage bridge={schedules} /></Suspense></AdminPresentation>;
}

export type WorkspaceSettings = SettingsProps & { trash?: DifmBridge['trash']; slots?: RendererSlots };

export function WorkspacePage({ panel, context, activity, phoneRuns, tasks, pdf, library, memory, notes, schedules, calendar, chat, useTranslate = useT }: {
  useTranslate?: typeof useT;
  panel: DifmPanel; calendar?: DifmBridge['calendar']; context: WorkspaceSettings; activity?: ActivityBridge; phoneRuns?: DifmBridge['phoneRuns']; pdf?: PdfBridge; library?: LibraryBridge; memory?: MemoryBridge; notes?: NotesBridge; schedules?: SchedulesBridge; chat?: ChatBridge; tasks: { bridge: TasksBridge | undefined; types: ListedTaskType[]; error: string };
}) {
  const t = useTranslate();
  if (panel.id === 'trash') return <Trash bridge={context.trash} />;
  const workPage = renderWorkPage({ panel, notes, memory, schedules, calendar, tasks: tasks.bridge, chat, t });
  if (workPage) return workPage;
  const filePage = renderLocalFilePage({ panel, library, pdf, t });
  if (filePage) return filePage;
  const view = panel.render.taskView;
  if (view) return <AdminPresentation>
    {tasks.error && <p role="alert">{t(tasks.error)}</p>}
    <TasksPage chat={chat} phoneRuns={phoneRuns} library={library && pdf ? { library, pdf } : undefined} bridge={tasks.bridge} types={tasks.types} inbox={view.inbox} typeId={view.typeId} />
  </AdminPresentation>;
  return renderAdminPage(panel, context, t, activity);
}

function renderAdminPage(panel: DifmPanel, context: WorkspaceSettings, t: ReturnType<typeof useT>, activity?: ActivityBridge) {
  if (panel.id === dashboardPage) return <AdminPresentation><Dashboard calendarExtra={context.slots?.dashboardCalendar} /></AdminPresentation>;
  if (panel.id === 'playground') return <AdminPresentation>
    <Suspense fallback={null}><Playground /></Suspense>
  </AdminPresentation>;
  if (panel.id === 'observability') return <AdminPresentation>
    <Suspense fallback={<p role="status">{t('Loading…')}</p>}><Observability /></Suspense>
  </AdminPresentation>;
  if (panel.id === 'settings') return <AdminPresentation><Settings {...context}
    workspaceExtra={<><TrashSettings bridge={context.trash} />{context.slots?.settingsWorkspace}</>} /></AdminPresentation>;
  const Page = Object.hasOwn(pages, panel.id) ? pages[panel.id as keyof typeof pages] : undefined;
  return Page ? <AdminPresentation><Page {...context} activity={activity} /></AdminPresentation> : <PagePlaceholder content={panel.render} description={panel.description} />;
}
