import { PageErrorBoundary, PageContentRecovery, type RecoveryPort } from './diagnostics/boundaries.tsx';
import { rendererRecovery } from './diagnostics/port.ts';
import { NotificationBell } from './pages/notifications/NotificationBell.tsx';
import { workspacePagePublication } from './page-publication.ts';
import { rememberWorkspaceBeforeChat } from '../features/first-call/renderer/index.ts';
import { assistantContextAt } from './assistant-context.ts';
import { loadCalendarPage } from '../features/calendar/renderer/index.ts';
import { invoke } from './bridge.ts';
import { replacePageHash } from './page-history.ts';
import { useMeetingControls } from '../features/meeting/renderer/index.ts';
import { ActionModeBanners } from './pages/action-modes/ActionModeViews.tsx';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type Ref } from 'react';
import { useI18n, useT } from '@jini-ai/ui';
import { dashboardPage } from '../contracts/dashboard.ts';
import Dashboard from './pages/Dashboard.tsx';
import type { RendererSlots } from './composition/slots.ts';
import type { AssistantAction } from '../contracts/assistant-context.ts';
import { pluginTranslator } from './i18n/plugin-text.ts';
import type { ListedTaskType, TasksBridge } from '../contracts/tasks.ts';
import type { PdfBridge } from '../contracts/pdf.ts';
import type { NotesBridge } from '../contracts/notes.ts';
import { renderNoteWorkspace } from './pages/notes/workspace-routes.tsx';
import type { MemoryBridge } from '../contracts/memory.ts';
import { MEMORY_PANEL_ID } from './pages/memory/panel.ts';
import type { SheetsBridge } from '../contracts/sheets.ts';
import { legacyOfficeRoute } from './pages/office/routes.ts';
import type { LibraryBridge } from '../contracts/library.ts';
import { LIBRARY_PANEL_ID, MEDIA_PANEL_ID, libraryRouteAliases } from './pages/library/panels.ts';
import type { SchedulesBridge } from '../contracts/schedules.ts';
import type { ActivityBridge } from '../contracts/activity.ts';
import type { ChatBridge, DifmBridge } from '../contracts/bridge.ts';
import type { FolderTreePreferences } from '../contracts/file-layout.ts';
import { ApiKeysLauncher } from './components/api-keys/ApiKeysLauncher.tsx';
import { AppSidebar } from './components/AppSidebar.tsx';
import { PageSectionContext } from './components/page-section.ts';
import { AdminPresentation } from './components/AdminPresentation.tsx';
import { CommandPrompts } from './components/CommandPrompts.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { AssistantLauncher, useAssistantCorner } from './components/AssistantLauncher.tsx';
import { hasWorkspaceModal, useWorkspaceModalFocus } from './components/workspace-overlay-focus.ts';
import { assistantId, chatApprovalNoticeId, PageBar } from './shared/ShellChrome.tsx';
import { SettingsMenu } from './components/SettingsMenu.tsx';
import { PagePlaceholder } from './components/PagePlaceholder.tsx';
import { AgentPlugins } from './pages/AgentPlugins.tsx';
import { Plugins } from './pages/Plugins.tsx';
import { Skills } from './pages/Skills.tsx';
import { Integrations } from './pages/Integrations.tsx';
import { SetupWizard, useSetupWizard } from './pages/workspace/SetupWizard.tsx';
import { Trash, TrashSettings } from './pages/Trash.tsx';
import { Settings, type SettingsProps } from './pages/Settings.tsx';
import { Activity } from './pages/Activity.tsx';
import { Secrets } from './pages/Secrets.tsx';
import { TasksPage } from './pages/tasks/TasksPage.tsx';
import { useTaskQuery } from './shared/task-query.ts';
import { Playground } from './pages/Playground.tsx';
import { pluginPageRoute } from '../contracts/plugin-pages.ts';
import { PluginFullPage } from './views/PluginFullPage.tsx';
import { CustomPage } from './views/CustomPage.tsx';
import { ViewsPage, usePluginPages, useSavedViews } from './views/ViewsPage.tsx';
import { customPanelId, fallbackViewPanel, isWorkspacePageRoute, viewsPanelId } from './views/routes.ts';
import { slidesPanelId } from './pages/slides/routes.ts';
import { PDFS_PANEL_ID } from './pages/pdfs/routes.ts';
import { designPanelId } from './pages/design/routes.ts';
import { FoldersWorkspace, useViewerSession } from '../features/files/renderer/index.ts';
import { usePageHash } from './shared/page-hash.ts';
import { FILES_PANEL_ID } from '../features/files/contracts/index.ts';
import { useAudioSettings } from './audio/use-audio-settings.ts';
import { useAppVersion } from './hooks/use-app-version.ts';
import { useAgentInventory } from './hooks/use-agent-inventory.ts';
import { useHashRoute } from './hooks/use-hash-route.ts';
import { useInterfacePreferences } from './hooks/use-interface-preferences.ts';
import { DRAWER_BELOW, useNarrowWindow } from './hooks/use-narrow-window.ts';
import { workspacePanels } from './nav/workspace-panels.ts';
import { createNavModel, findPanel, type NavModel } from './nav/nav-model.ts';
import { HOME_PANEL_ID, SCHEDULES_PANEL_ID, type DifmPanel, type PageContent } from './nav/panels.ts';

export interface AppProps {
  readonly model: NavModel<PageContent>;
  readonly bridge: DifmBridge | undefined;
  readonly slots?: RendererSlots;
  readonly recovery?: RecoveryPort;
}

function useTaskTypes(bridge: TasksBridge | undefined) {
  const read = useCallback(() => bridge?.types(), [bridge]);
  const { data, error } = useTaskQuery({ bridge, read });
  const i18n = useI18n();
  const localized = useMemo(() => (data ?? []).map((type) => ({
    ...type, plural: pluginTranslator(type.i18n, i18n)(type.plural),
  })), [data, i18n]);
  return { types: data ?? [], localized, error };
}

function useWorkspaceNav({ model: base, bridge }: AppProps) {
  useEffect(() => rememberWorkspaceBeforeChat(assistantContextAt), []);
  const saved = useSavedViews(bridge?.views);
  const pluginPages = usePluginPages(bridge?.views);
  const { types, localized, error } = useTaskTypes(bridge?.tasks);
  const model = useMemo(() => createNavModel({
    panels: workspacePanels(base.panels, localized, bridge?.views && { saved: saved.views, plugins: pluginPages }),
    defaultPanelId: base.defaultPanelId,
  }), [base, bridge?.views, localized, saved.views, pluginPages]);
  return { model, types, error, saved };
}

function useActiveWorkspace(model: NavModel<PageContent>) {
  const activeId = useHashRoute({ model, acceptUnlisted: isWorkspacePageRoute, aliases: workspaceRouteAliases });
  return { activeId, panel: workspacePanel(model, activeId) };
}

function workspacePanel(model: NavModel<PageContent>, id: string) {
  return model.panels.find((panel) => panel.id === id) ?? fallbackViewPanel(id) ?? findPanel({ model, id });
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

/** The translated sidebar section label of the open page, used as its heading eyebrow. */
function useSectionLabel({ groups, activeId }: { groups: readonly { label?: string; items: readonly { id: string }[] }[]; activeId: string }) {
  const t = useT();
  const label = groups.find(({ items }) => items.some(({ id }) => id === activeId))?.label;
  return label ? t(label) : undefined;
}

/** Below 760px the dock is an overlay drawer: a click outside it closes it (the CSS hides this above that width). */
function DockBackdrop({ show, close }: { show: boolean; close: () => void }) {
  const t = useT();
  return show ? <button type="button" className="difm-dock-backdrop" tabIndex={-1} aria-label={t('Close assistant')} onClick={close} /> : null;
}

export function App({ model: baseModel, bridge, slots, recovery = rendererRecovery }: AppProps) {
  useWorkspaceModalFocus();
  const { model, types, error: taskNavError, saved } = useWorkspaceNav({ model: baseModel, bridge });
  useLegacyOfficeRoute();
  const { activity, phoneRuns, chat, appData, pdf, memory, notes, library, sheets, schedules, calendar, notifications, messaging, views, commands, audio, recording, plugins, secrets, backups, trash, logins } = bridge ?? {};
  const presentation = useInterfacePreferences({ bridge: appData });
  const viewer = useViewerSession(usePageHash(), bridge);
  const { fileViewer, hasFilePage } = fileWorkspaceState({ viewer, bridge });
  const filePage = () => renderFileWorkspace(bridge, viewer, saved, presentation.folderTree);
  const { activeId, panel } = useActiveWorkspace(model);
  const pageSection = useSectionLabel({ groups: model.groups, activeId });
  const version = useAppVersion({ bridge });
  const inventory = useAgentInventory({ bridge: chat });
  const audioState = useAudioSettings({ audio, plugins });
  const { setupModal, openSetup, sample } = useWorkspaceSetup({ bridge, presentation });
  const chatPage = activeId === HOME_PANEL_ID;
  const dock = useChatDock(chatPage, fileViewer, commands);
  const placement = useAssistantCorner();
  const showAssistant = useAssistantAction(chatPage, placement.apply, dock.setDockOpen);
  const drawerOpen = useNarrowWindow({ below: DRAWER_BELOW }) && dock.dockOpen;
  const [approvalSlot, setApprovalSlot] = useState<HTMLDivElement | null>(null);
  const [secretsVersion, refreshSecrets] = useState(0);
  const meeting = useMeetingControls(recording, chatPage, dock.setDockOpen);
  return (
    <div className="difm-shell" data-wrap-tabs={presentation.preferences.wrapTabs}>
      <CommandPrompts bridge={commands} logins={logins} showAssistant={showAssistant} />
      <SkipLink />
      <div className="difm-workspace">
        <AppSidebar groups={model.groups} activeId={activeId} preferences={presentation.sidebar} calendar={calendar} viewingFile={fileViewer} version={version} />
        <main className="difm-main" data-chat-page={chatPage} data-dock-side={placement.side} id="main-content" tabIndex={-1}>
          <WorkspacePageColumn {...{ bridge, presentation, chatPage, drawerOpen, dock, placement }} approvalSlot={setApprovalSlot} slots={slots}
            managed={() => { if (activeId === 'secrets') refreshSecrets((current) => current + 1); }}>
            <PageSectionContext.Provider value={pageSection}>
              <PageContentRecovery route={activeId} port={recovery} resetKey={secretsVersion} viewer={hasFilePage}
                publication={workspacePagePublication.revision} render={() => renderActivePage({ activeId, panel, bridge, views, saved, filePage: filePage() }) ??
                  <WorkspacePage panel={panel} pdf={pdf} schedules={schedules} calendar={calendar} library={library} sheets={sheets} memory={memory} notes={notes} chat={chat} tasks={{ bridge: bridge?.tasks, types, error: taskNavError }} context={{ ...presentation, inventory, canScan: Boolean(chat), version, notifications, messaging, audio, audioState, secrets, backups, openSetup, trash, slots }} activity={activity} phoneRuns={phoneRuns} />} />
            </PageSectionContext.Provider>
          </WorkspacePageColumn>
          <DockBackdrop show={dock.dockOpen} close={dock.closeChat} />
          <PageErrorBoundary screen={chatPage ? 'chat' : 'assistant'} port={recovery} hidden={!chatPage && !dock.dockOpen}><ChatPanel bridge={chat} sample={sample} audio={audio} audioSettings={audioState.settings} inventory={inventory} history={presentation.history} hidden={!chatPage && !dock.dockOpen}
            meeting={meeting.composer} meetingReview={meeting.review} agentPluginsMode={presentation.preferences.agentPlugins} approvalSlot={approvalSlot}
            drawerHeader={drawerOpen && <div className="difm-dock-notices"><ActionModeBanners bridge={bridge} /><div id={chatApprovalNoticeId} ref={setApprovalSlot} /></div>}
            dock={chatPage ? undefined : { onClose: dock.closeChat, onExpand: dock.expandChat }} /></PageErrorBoundary>
        </main>
        {presentation.saveError && <p role="status" className="difm-preference-status">{presentation.saveError}</p>}
      </div>
      {meeting.dialogs}{setupModal}
    </div>
  );
}

function PageNotifications({ bridge }: { bridge: NonNullable<DifmBridge['notifications']> | undefined }) {
  return bridge ? <NotificationBell bridge={bridge} /> : null;
}

function WorkspacePageColumn({ bridge, presentation, chatPage, drawerOpen, dock, placement, approvalSlot, managed, slots, children }: {
  bridge?: DifmBridge; presentation: ReturnType<typeof useInterfacePreferences>; chatPage: boolean; drawerOpen: boolean;
  dock: ReturnType<typeof useChatDock>; placement: ReturnType<typeof useAssistantCorner>;
  approvalSlot: Ref<HTMLDivElement>; managed: () => void; slots?: RendererSlots; children: ReactNode;
}) {
  const { theme, font, locale } = presentation.preferences;
  return <div className="difm-page-frame" inert={drawerOpen}>
    <PageBar end={slots?.pageBarEnd} commandBridge={Boolean(bridge?.commands)} approvalSlot={drawerOpen ? undefined : approvalSlot} notifications={<PageNotifications bridge={bridge?.notifications} />}
      keys={<PageBarKeys bridge={bridge} managed={managed} />}
      settings={<SettingsMenu theme={theme} font={font} locale={locale} onLocaleChange={presentation.onLocaleChange}
        onThemeChange={presentation.onThemeChange} onFontChange={presentation.onFontChange} />}
      assistant={!chatPage && <AssistantLauncher button={dock.assistantButton} open={dock.dockOpen} toggle={dock.toggle} placement={placement} />} />
    {!drawerOpen && <ActionModeBanners bridge={bridge} />}
    {!chatPage && <div className="difm-page-body">
      {children}
      {!dock.dockOpen && <AssistantLauncher floating button={dock.fabButton} open={false} toggle={dock.toggle} placement={placement} />}
    </div>}
  </div>;
}

function useAssistantAction(chatPage: boolean, move: ReturnType<typeof useAssistantCorner>['apply'], setOpen: ReturnType<typeof useChatDock>['setDockOpen']) {
  return useCallback((action: AssistantAction) => {
    if (chatPage) return;
    if (action.type === 'move') move(action.corner);
    else if (action.type === 'toggle') setOpen((open) => !open);
    else setOpen(action.type === 'open');
  }, [chatPage, move, setOpen]);
}

const workspaceRouteAliases = new Map([...libraryRouteAliases, ['files', FILES_PANEL_ID]]);

function fileWorkspaceState({ viewer, bridge }: { viewer: ReturnType<typeof useViewerSession>; bridge?: DifmBridge }) {
  return { fileViewer: viewer.viewing && Boolean(bridge?.files), hasFilePage: Boolean(bridge?.files && (viewer.place || viewer.route)) };
}

function SkipLink() {
  const t = useT();
  return (
    <a href="#main-content" className="difm-skip" onClick={(event) => {
      event.preventDefault(); document.getElementById('main-content')?.focus();
    }}>{t('Skip to content')}</a>
  );
}

const assistantDockSessionKey = 'difm.assistant.dock';

function restoreChatDockFocus(returnToFab: boolean, fabButton: HTMLButtonElement | null, assistantButton: HTMLButtonElement | null) {
  (returnToFab ? fabButton ?? assistantButton : assistantButton)?.focus();
}

function useChatDock(chatPage: boolean, fileViewer: boolean, commands: DifmBridge['commands']) {
  const assistantButton = useRef<HTMLButtonElement>(null);
  const fabButton = useRef<HTMLButtonElement>(null);
  const returnToFab = useRef(false);
  const wasOpen = useRef(false);
  const [dockOpen, setDockOpen] = useState(() => sessionStorage.getItem(assistantDockSessionKey) === 'open');
  useOfficeAssistant(setDockOpen);
  useEffect(() => { if (fileViewer) setDockOpen(true); }, [fileViewer]);
  const closeChat = useCallback(() => setDockOpen(false), []);
  useEffect(() => {
    const open = !chatPage && dockOpen;
    if (chatPage) setDockOpen(false);
    sessionStorage.setItem(assistantDockSessionKey, open ? 'open' : 'closed');
    if (open) document.getElementById(assistantId)?.focus();
    else if (!chatPage && wasOpen.current) {
      restoreChatDockFocus(returnToFab.current, fabButton.current, assistantButton.current);
      returnToFab.current = false;
    }
    wasOpen.current = open;
  }, [chatPage, dockOpen]);
  useEffect(() => {
    if (chatPage || !dockOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !hasWorkspaceModal() && !document.querySelector('[data-menu-panel], .jini-runtime-popover')) closeChat();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [chatPage, dockOpen, closeChat]);
  const toggle = useCallback((event?: MouseEvent<HTMLButtonElement>) => {
    if (chatPage) return;
    if (event || !dockOpen) returnToFab.current = Boolean(event && event.currentTarget === fabButton.current);
    if (commands) void invoke('assistant.toggle', {}).catch(() => {});
    else setDockOpen((open) => !open);
  }, [chatPage, commands, dockOpen]);
  useEffect(() => {
    if (chatPage) return;
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.repeat || event.key.toLowerCase() !== 'k') return;
      if (hasWorkspaceModal()) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [chatPage, toggle]);
  const expandChat = () => { setDockOpen(false); showChat(commands); };
  return { assistantButton, fabButton, dockOpen: dockOpen && !chatPage, toggle, closeChat, expandChat, setDockOpen };
}

function useOfficeAssistant(setOpen: (open: boolean) => void) {
  useEffect(() => {
    const open = () => setOpen(true);
    window.addEventListener('difm:office-assist', open);
    return () => window.removeEventListener('difm:office-assist', open);
  }, [setOpen]);
}

function useLegacyOfficeRoute() {
  useEffect(() => {
    const redirect = () => {
      const route = legacyOfficeRoute();
      if (route) replacePageHash(route);
    };
    redirect();
    window.addEventListener('hashchange', redirect);
    return () => window.removeEventListener('hashchange', redirect);
  }, []);
}

function OfficeLoading() {
  const t = useT();
  return <p role="status">{t('Opening Office…')}</p>;
}

function SlidesLoading() {
  const t = useT();
  return <p role="status">{t('Loading Slides…')}</p>;
}

function renderOffice(id: string, bridge?: DifmBridge) {
  const kind = id === 'office-docs' ? 'Document' : id === 'office-sheets' ? 'Spreadsheet' : undefined;
  if (bridge?.views && kind) return <Suspense fallback={<OfficeLoading />}><OfficePage kind={kind} bridge={bridge.views} library={bridge.library} /></Suspense>;
}

const SlidesPage = lazy(() => import('./pages/slides/SlidesPage.tsx'));

function renderSlidesPage(id: string, bridge: DifmBridge | undefined) {
  if (id !== slidesPanelId) return;
  const office = bridge?.decks && { decks: bridge.decks, library: bridge.library, sheets: bridge.sheets };
  return <AdminPresentation><Suspense fallback={<SlidesLoading />}>
    <SlidesPage bridge={office} />
  </Suspense></AdminPresentation>;
}

const DesignPage = lazy(() => import('./pages/design/DesignPage.tsx'));

function DesignLoading() {
  const t = useT();
  return <p role="status">{t('Loading Design…')}</p>;
}

function renderDesignPage(id: string, bridge: DifmBridge | undefined) {
  if (id !== designPanelId) return;
  return <AdminPresentation><Suspense fallback={<DesignLoading />}>
    <DesignPage bridge={bridge?.design} />
  </Suspense></AdminPresentation>;
}

const PdfFile = lazy(() => import('./pages/pdf/PdfFile.tsx'));
const OfficeFileEditor = lazy(() => import('./pages/office/OfficePage.tsx').then(({ OfficeFileEditor }) => ({ default: OfficeFileEditor })));

function ViewerLoading() {
  const t = useT();
  return <p className="difm-file-viewer-notice" role="status">{t('Opening file…')}</p>;
}

function renderFileWorkspace(bridge: DifmBridge | undefined, session: ReturnType<typeof useViewerSession>, saved: ReturnType<typeof useSavedViews>, tree: FolderTreePreferences) {
  if ((!session.place && !session.route) || !bridge?.files) return;
  const { files, library, pdf, views, decks, design, notes, tasks, chat } = bridge;
  return <Suspense fallback={<ViewerLoading />}><FoldersWorkspace session={session} tree={tree} ports={{ files, library, pdf, views, decks, design, notes }} tasks={tasks} conversations={chat.history} editors={{
    deck: (itemId) => <Suspense fallback={<SlidesLoading />}><SlidesPage itemId={itemId} bridge={decks && { decks, library, sheets: bridge.sheets }} /></Suspense>,
    board: (itemId) => <Suspense fallback={<DesignLoading />}><DesignPage itemId={itemId} bridge={design} /></Suspense>,
    page: (pinnedId) => views && <AdminPresentation><ViewsPage bridge={views} saved={saved} pinnedId={pinnedId} /></AdminPresentation>,
    pdf: (file) => <Suspense fallback={<ViewerLoading />}><PdfFile {...file} bridge={pdf} /></Suspense>,
    office: ({ onOpen, ...file }) => views && <Suspense fallback={<ViewerLoading />}><OfficeFileEditor {...file} onOpen={onOpen} bridge={views} /></Suspense>,
  }} /></Suspense>;
}

function renderViewsPage({ panel, bridge, saved }: { panel: DifmPanel; bridge: DifmBridge['views']; saved: ReturnType<typeof useSavedViews> }) {
  if (panel.id === customPanelId && bridge) return <AdminPresentation><CustomPage bridge={bridge} pages={saved.views} error={saved.error} /></AdminPresentation>;
  if (bridge && pluginPageRoute.safeParse(panel.id).success) {
    const page = panel.render.pluginPage;
    if (page?.trust === 'stub') return <AdminPresentation><PagePlaceholder content={panel.render} description={page.description} /></AdminPresentation>;
    return <AdminPresentation><PluginFullPage bridge={bridge} route={panel.id} page={page} /></AdminPresentation>;
  }
  if (panel.id !== viewsPanelId && !panel.render.savedViewId) return;
  return <AdminPresentation><ViewsPage bridge={bridge} saved={saved} pinnedId={panel.render.savedViewId} /></AdminPresentation>;
}

function renderActivePage({ activeId, panel, bridge, views, saved, filePage }: Omit<Parameters<typeof renderViewsPage>[0], 'bridge'> & {
  activeId: string; bridge?: DifmBridge; views?: DifmBridge['views']; filePage?: ReturnType<typeof renderFileWorkspace>;
}) {
  return filePage ?? renderOffice(activeId, bridge) ?? renderSlidesPage(activeId, bridge) ?? renderDesignPage(activeId, bridge)
    ?? renderViewsPage({ panel, bridge: views, saved });
}

function PageBarKeys({ bridge, managed }: { bridge?: DifmBridge; managed: () => void }) {
  return bridge?.apiKeys
    ? <ApiKeysLauncher bridge={bridge.apiKeys} openLink={bridge.chat.openPublicLink} managed={managed} /> : null;
}

const pages = { activity: Activity, plugins: Plugins, 'agent-plugins': AgentPlugins, skills: Skills, integrations: Integrations, secrets: Secrets, playground: Playground } as const;

const CalendarPage = lazy(loadCalendarPage);
const SchedulesPage = lazy(() => import('../features/schedules/renderer/index.ts'));
const MemoryPage = lazy(() => import('./pages/memory/MemoryPage.tsx'));

const LibraryPage = lazy(() => import('./pages/library/LibraryPage.tsx'));
const PdfsPage = lazy(() => import('./pages/pdfs/PdfsPage.tsx'));

const OfficePage = lazy(() => import('./pages/office/OfficePage.tsx'));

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

function renderWorkPage({ panel, notes, memory, schedules, calendar, tasks, chat, t }: {
  panel: DifmPanel; calendar?: DifmBridge['calendar']; tasks?: TasksBridge; notes?: NotesBridge; memory?: MemoryBridge; schedules?: SchedulesBridge; chat?: ChatBridge; t: ReturnType<typeof useT>;
}) {
  if (panel.id === 'calendar' && calendar) return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading calendar…')}</p>}>
    <CalendarPage bridge={calendar} onTasksChanged={tasks?.onChanged} onSchedulesChanged={schedules?.onChanged} />
  </Suspense></AdminPresentation>;
  const notesPage = renderNoteWorkspace({ id: panel.id, bridge: notes });
  if (notesPage) return notesPage;
  if (panel.id === MEMORY_PANEL_ID) return <AdminPresentation>
    <Suspense fallback={<p role="status">{t('Loading memory…')}</p>}><MemoryPage bridge={memory} history={chat?.history} /></Suspense>
  </AdminPresentation>;
  if (panel.id === SCHEDULES_PANEL_ID && schedules) return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading schedules…')}</p>}><SchedulesPage bridge={schedules} /></Suspense></AdminPresentation>;
}

function WorkspacePage({ panel, context, activity, phoneRuns, tasks, pdf, library, sheets, memory, notes, schedules, calendar, chat }: {
  panel: DifmPanel; calendar?: DifmBridge['calendar']; context: SettingsProps & { trash?: DifmBridge['trash']; slots?: RendererSlots }; activity?: ActivityBridge; phoneRuns?: DifmBridge['phoneRuns']; pdf?: PdfBridge; library?: LibraryBridge; sheets?: SheetsBridge; memory?: MemoryBridge; notes?: NotesBridge; schedules?: SchedulesBridge; chat?: ChatBridge; tasks: { bridge: TasksBridge | undefined; types: ListedTaskType[]; error: string };
}) {
  const t = useT();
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
  return renderAdminPage(panel, context, activity);
}

function renderAdminPage(panel: DifmPanel, context: SettingsProps & { trash?: DifmBridge['trash']; slots?: RendererSlots }, activity?: ActivityBridge) {
  if (panel.id === dashboardPage) return <AdminPresentation><Dashboard calendarExtra={context.slots?.dashboardCalendar} /></AdminPresentation>;
  if (panel.id === 'settings') return <AdminPresentation><Settings {...context}
    workspaceExtra={<><TrashSettings bridge={context.trash} />{context.slots?.settingsWorkspace}</>} /></AdminPresentation>;
  const Page = Object.hasOwn(pages, panel.id) ? pages[panel.id as keyof typeof pages] : undefined;
  return Page ? <AdminPresentation><Page {...context} activity={activity} /></AdminPresentation> : <PagePlaceholder content={panel.render} description={panel.description} />;
}
