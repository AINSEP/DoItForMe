import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { ListedTaskType, TasksBridge } from '../contracts/tasks.ts';
import type { PdfBridge } from '../contracts/pdf.ts';
import type { NotesBridge } from '../contracts/notes.ts';
import { renderNoteWorkspace } from './pages/notes/workspace-routes.tsx';
import type { MemoryBridge } from '../contracts/memory.ts';
import { MEMORY_PANEL_ID } from './pages/memory/panel.ts';
import type { SheetsBridge } from '../contracts/sheets.ts';
import type { LibraryBridge } from '../contracts/library.ts';
import { LIBRARY_PANEL_ID, libraryRouteAliases } from './pages/library/panels.ts';
import type { SchedulesBridge } from '../contracts/schedules.ts';
import type { ChatBridge, DifmBridge } from '../contracts/bridge.ts';
import { ApiKeysLauncher } from './components/api-keys/ApiKeysLauncher.tsx';
import { AppSidebar } from './components/AppSidebar.tsx';
import { AdminPresentation } from './components/AdminPresentation.tsx';
import { CommandPrompts } from './components/CommandPrompts.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { assistantId, Toolbar } from './components/ShellChrome.tsx';
import { PagePlaceholder } from './components/PagePlaceholder.tsx';
import { AgentPlugins } from './pages/AgentPlugins.tsx';
import { Plugins } from './pages/Plugins.tsx';
import { Skills } from './pages/Skills.tsx';
import { Integrations } from './pages/Integrations.tsx';
import { SetupWizard, useSetupWizard } from './pages/workspace/SetupWizard.tsx';
import { Settings, type SettingsProps } from './pages/Settings.tsx';
import { Secrets } from './pages/Secrets.tsx';
import { TasksPage } from './pages/tasks/TasksPage.tsx';
import { useTaskQuery } from './pages/tasks/task-query.ts';
import { Playground } from './pages/Playground.tsx';
import { slidesPanelId } from './pages/slides/routes.ts';
import { ViewsPage, useSavedViews } from './views/ViewsPage.tsx';
import { viewPanels, viewsPanel, viewsPanelId } from './views/routes.ts';
import { useAudioSettings } from './audio/use-audio-settings.ts';
import { useAppVersion } from './hooks/use-app-version.ts';
import { useAgentInventory } from './hooks/use-agent-inventory.ts';
import { useHashRoute } from './hooks/use-hash-route.ts';
import { useInterfacePreferences } from './hooks/use-interface-preferences.ts';
import { createNavModel, findPanel, type NavModel } from './nav/nav-model.ts';
import { HOME_PANEL_ID, SCHEDULES_PANEL_ID, taskTypePanels, type DifmPanel, type PageContent } from './nav/panels.ts';

export interface AppProps {
  readonly model: NavModel<PageContent>;
  readonly bridge: DifmBridge | undefined;
}

function useTaskNav({ model, bridge }: { model: NavModel<PageContent>; bridge: TasksBridge | undefined }) {
  const read = useCallback(() => bridge?.types(), [bridge]);
  const { data, error } = useTaskQuery({ bridge, read });
  const expanded = useMemo(() => data ? createNavModel({
    panels: [...model.panels, ...taskTypePanels({ types: data })], defaultPanelId: model.defaultPanelId,
  }) : model, [data, model]);
  return { model: expanded, types: data ?? [], error };
}

function useWorkspaceNav({ model: base, bridge }: AppProps) {
  const saved = useSavedViews(bridge?.views);
  const { model: taskModel, types, error } = useTaskNav({ model: base, bridge: bridge?.tasks });
  const model = useMemo(() => bridge?.views ? createNavModel({
    panels: [...taskModel.panels, viewsPanel, ...viewPanels(saved.views)], defaultPanelId: taskModel.defaultPanelId,
  }) : taskModel, [bridge?.views, taskModel, saved.views]);
  return { model, types, error, saved };
}

function useWorkspaceSetup({ bridge, presentation }: { bridge?: DifmBridge; presentation: ReturnType<typeof useInterfacePreferences> }) {
  const setup = useSetupWizard(bridge?.setup);
  const [sample, setSample] = useState<{ prompt: string }>();
  const openSample = (prompt: string) => { setSample({ prompt }); showChat(bridge?.commands); };
  const setupModal = bridge?.setup && setup.open
    ? <SetupWizard ports={{ setup: bridge.setup, plugins: bridge.plugins, apiKeys: bridge.apiKeys, openLink: bridge.chat.openPublicLink }}
        language={{ locale: presentation.preferences.locale, changeLocale: presentation.onLocaleChange }} close={setup.close} openSample={openSample} />
    : null;
  return { setupModal, sample, openSetup: bridge?.setup ? setup.launch : undefined };
}

function showChat(bridge: DifmBridge['commands']) {
  const fallback = () => { location.hash = '/' + HOME_PANEL_ID; };
  if (bridge) void bridge.navigate({ page: HOME_PANEL_ID }).catch(fallback);
  else fallback();
}

function useAssistantDock(chatPage: boolean, commands: DifmBridge['commands']) {
  const assistantButton = useRef<HTMLButtonElement>(null);
  const [dockOpen, setDockOpen] = useState(false);
  const closeChat = useCallback(() => {
    setDockOpen(false);
    assistantButton.current?.focus();
  }, []);
  useEffect(() => {
    if (chatPage) setDockOpen(false);
    if (chatPage || !dockOpen) return;
    document.getElementById(assistantId)?.focus();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeChat();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [chatPage, dockOpen, closeChat]);
  const expandChat = () => { setDockOpen(false); showChat(commands); };
  return { assistantButton, dockOpen, setDockOpen, closeChat, expandChat };
}

export function App({ model: baseModel, bridge }: AppProps) {
  const { model, types, error: taskNavError, saved } = useWorkspaceNav({ model: baseModel, bridge });
  const activeId = useHashRoute({ model, aliases: libraryRouteAliases });
  const panel = findPanel({ model, id: activeId });
  const version = useAppVersion({ bridge });
  const { chat, appData, pdf, memory, notes, library, sheets, schedules, notifications, messaging, views, commands, audio, plugins, secrets, backups } = bridge ?? {};
  const inventory = useAgentInventory({ bridge: chat });
  const presentation = useInterfacePreferences({ bridge: appData });
  const audioState = useAudioSettings({ audio, plugins });
  const t = useT();
  const { setupModal, openSetup, sample } = useWorkspaceSetup({ bridge, presentation });
  const chatPage = activeId === HOME_PANEL_ID;
  const viewPage = renderSpecialPage({ activeId, panel, bridge, views, saved });
  const { assistantButton, dockOpen, setDockOpen, closeChat, expandChat } = useAssistantDock(chatPage, commands);
  const [secretsVersion, refreshSecrets] = useState(0);
  const manageSecrets = () => { if (activeId === 'secrets') refreshSecrets((current) => current + 1); };
  return (
    <div className="difm-shell" data-wrap-tabs={presentation.preferences.wrapTabs}>
      <CommandPrompts bridge={commands} />
      <a href="#main-content" className="difm-skip" onClick={(event) => {
        event.preventDefault(); document.getElementById('main-content')?.focus();
      }}>{t('Skip to content')}</a>
      <Toolbar keys={<ToolbarKeys bridge={bridge} managed={manageSecrets} />} version={version} notifications={notifications} assistant={chatPage ? undefined : {
        open: dockOpen, buttonRef: assistantButton, onToggle: () => setDockOpen((open) => !open),
      }} />
      <div className="difm-workspace">
        <AppSidebar groups={model.groups} activeId={activeId} />
        <main className="difm-main" id="main-content" tabIndex={-1}>
          {!chatPage && <div className="difm-page-content" key={activeId === 'secrets' ? `${activeId}-${secretsVersion}` : activeId}>
            {viewPage ?? <WorkspacePage panel={panel} pdf={pdf} schedules={schedules} library={library} sheets={sheets} memory={memory} notes={notes} chat={chat} tasks={{ bridge: bridge?.tasks, types, error: taskNavError }} context={{ ...presentation, inventory, canScan: Boolean(chat), version, notifications, messaging, audio, audioState, secrets, backups, openSetup }} />}
          </div>}
          <ChatPanel bridge={chat} sample={sample} audio={audio} audioSettings={audioState.settings} inventory={inventory} history={presentation.history} hidden={!chatPage && !dockOpen}
            dock={chatPage ? undefined : { onClose: closeChat, onExpand: expandChat }} />
        </main>
        {presentation.saveError && <p role="status" className="difm-preference-status">{presentation.saveError}</p>}
      </div>
      {setupModal}
    </div>
  );
}

const SlidesPage = lazy(() => import('./pages/slides/SlidesPage.tsx'));

function renderSlidesPage(id: string, bridge: DifmBridge | undefined) {
  if (id !== slidesPanelId) return;
  const office = bridge?.decks && { decks: bridge.decks, library: bridge.library, sheets: bridge.sheets };
  return <AdminPresentation><Suspense fallback={<p role="status">Loading Slides…</p>}>
    <SlidesPage bridge={office} />
  </Suspense></AdminPresentation>;
}

function renderViewsPage({ panel, bridge, saved }: { panel: DifmPanel; bridge: DifmBridge['views']; saved: ReturnType<typeof useSavedViews> }) {
  if (panel.id !== viewsPanelId && !panel.render.savedViewId) return;
  return <AdminPresentation><ViewsPage bridge={bridge} saved={saved} pinnedId={panel.render.savedViewId} /></AdminPresentation>;
}

function renderSpecialPage({ activeId, panel, bridge, views, saved }: Omit<Parameters<typeof renderViewsPage>[0], 'bridge'> & {
  activeId: string; bridge?: DifmBridge; views?: DifmBridge['views'];
}) {
  return renderSlidesPage(activeId, bridge) ?? renderViewsPage({ panel, bridge: views, saved });
}

function ToolbarKeys({ bridge, managed }: { bridge?: DifmBridge; managed: () => void }) {
  return bridge?.apiKeys
    ? <ApiKeysLauncher bridge={bridge.apiKeys} openLink={bridge.chat.openPublicLink} managed={managed} /> : null;
}

const pages = { plugins: Plugins, 'agent-plugins': AgentPlugins, skills: Skills, integrations: Integrations, settings: Settings, secrets: Secrets, playground: Playground } as const;

const SchedulesPage = lazy(() => import('./pages/schedules/SchedulesPage.tsx'));
const MemoryPage = lazy(() => import('./pages/memory/MemoryPage.tsx'));

const LibraryPage = lazy(() => import('./pages/library/LibraryPage.tsx'));

function renderLocalFilePage({ panel, library, pdf, sheets, notes, chat, tasks, t }: {
  panel: DifmPanel; library?: LibraryBridge; pdf?: PdfBridge; sheets?: SheetsBridge;
  notes?: NotesBridge; chat?: ChatBridge; tasks?: TasksBridge; t: ReturnType<typeof useT>;
}) {
  if (panel.id !== LIBRARY_PANEL_ID || !library || !pdf) return undefined;
  return <AdminPresentation>
    <Suspense fallback={<p role="status">{t('Loading Library…')}</p>}>
      <LibraryPage library={library} pdf={pdf} tasks={tasks} sheets={sheets} notes={notes} conversations={chat?.history} />
    </Suspense>
  </AdminPresentation>;
}

function renderWorkPage({ panel, notes, memory, schedules, t }: {
  panel: DifmPanel; notes?: NotesBridge; memory?: MemoryBridge; schedules?: SchedulesBridge; t: ReturnType<typeof useT>;
}) {
  const notesPage = renderNoteWorkspace({ id: panel.id, bridge: notes });
  if (notesPage) return notesPage;
  if (panel.id === MEMORY_PANEL_ID) return <AdminPresentation>
    <Suspense fallback={<p role="status">{t('Loading memory…')}</p>}><MemoryPage bridge={memory} /></Suspense>
  </AdminPresentation>;
  if (panel.id === SCHEDULES_PANEL_ID && schedules) return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading schedules…')}</p>}><SchedulesPage bridge={schedules} /></Suspense></AdminPresentation>;
}

function WorkspacePage({ panel, context, tasks, pdf, library, sheets, memory, notes, schedules, chat }: {
  panel: DifmPanel; context: SettingsProps; pdf?: PdfBridge; library?: LibraryBridge; sheets?: SheetsBridge; memory?: MemoryBridge; notes?: NotesBridge; schedules?: SchedulesBridge; chat?: ChatBridge; tasks: { bridge: TasksBridge | undefined; types: ListedTaskType[]; error: string };
}) {
  const t = useT();
  const workPage = renderWorkPage({ panel, notes, memory, schedules, t });
  if (workPage) return workPage;
  const filePage = renderLocalFilePage({ panel, library, pdf, sheets, notes, chat, tasks: tasks.bridge, t });
  if (filePage) return filePage;
  const view = panel.render.taskView;
  if (view) return <AdminPresentation>
    {tasks.error && <p role="alert">{tasks.error}</p>}
    <TasksPage library={library && pdf ? { library, pdf } : undefined} bridge={tasks.bridge} types={tasks.types} inbox={view.inbox} typeId={view.typeId} />
  </AdminPresentation>;
  const Page = Object.hasOwn(pages, panel.id) ? pages[panel.id as keyof typeof pages] : undefined;
  return Page ? <AdminPresentation><Page {...context} /></AdminPresentation> : <PagePlaceholder content={panel.render} description={panel.description} />;
}
