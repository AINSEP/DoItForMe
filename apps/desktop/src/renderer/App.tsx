import { openRoute } from '@difm/contracts/route-location';
import { LostNoteSaves } from './composition/notes-lost-saves.tsx';
import { openPageEventName } from '@difm/contracts';
import type { RecoveryPort } from './diagnostics/boundaries.tsx';
import { assistantId } from './shared/ShellChrome.tsx';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { WorkspaceContent } from './shell/WorkspaceContent.tsx';
import { SkipLink, WorkspacePageColumn } from './shell/WorkspaceChrome.tsx';
import { WorkspaceChat } from './shell/WorkspaceChat.tsx';
import { useAssistantCorner } from './components/AssistantLauncher.tsx';
import type { TasksBridge } from '../contracts/tasks.ts';
import type { DifmBridge } from '../contracts/bridge.ts';
import {
  libraryRouteAliases, HOME_PANEL_ID, type PageContent, legacyOfficeRoute, legacySettingsRoute, workspacePanels, createNavModel,
  findPanel, sidebarActiveId, type NavModel,
} from '@difm/contracts';
import { fallbackViewPanel, isWorkspacePageRoute } from './views/routes.ts';
import { useViewerSession } from './composition/files.ts';
import { rendererRecovery } from './diagnostics/port.ts';
import { rememberWorkspaceBeforeChat } from './composition/page-context.ts';
import { assistantContextAt } from './assistant-context.ts';
import { bindFilesActions, invoke } from './bridge.ts';
import { replacePageHash } from './page-history.ts';
import { useMeetingControls } from './composition/meeting.tsx';
import { useI18n, useT } from '@jini-ai/ui';
import type { RendererSlots } from './composition/slots.ts';
import type { AssistantAction } from '../contracts/assistant-context.ts';
import { pluginTranslator } from './i18n/plugin-text.ts';
import { ApiKeysLauncher } from './composition/vault-ui.tsx';
import { CommandPaletteLauncher } from './composition/command-palette.tsx';
import { AppSidebar, useUniquePanelIds, type SidebarHooks } from './components/AppSidebar.tsx';
import { useSidebar } from '@jini-ai/admin/react';
import { useSidebarEmptyClickToggle } from '@jini-ai/admin/shell/hooks/use-sidebar-empty-click-toggle.hooks';
import { useSortableOrder } from '@jini-ai/ui/sortable/react';
import { useSidebarDrop } from './nav/use-sidebar-drop.ts';
import { useRevealCurrent } from './nav/use-reveal-current.ts';
import { useLearningWaiting } from './nav/use-learning-waiting.ts';
import { CommandPrompts } from './components/CommandPrompts.tsx';
import { hasWorkspaceModal, useWorkspaceModalFocus } from './components/workspace-overlay-focus.ts';
import { SetupWizard, useSetupWizard } from './composition/admin-pages.tsx';
import { useTaskQuery } from './shared/task-query.ts';
import { usePluginPages, useSavedViews } from './views/ViewsPage.tsx';
import { usePageHash } from './shared/page-hash.ts';
import { FILES_PANEL_ID } from '@difm/contracts/files';
import { currentRouteHash, subscribeRouteAddress, useRouteAddress } from './shared/route-address.ts';
import { useAudioSettings } from './audio/use-audio-settings.ts';
import { useAppVersion } from './hooks/use-app-version.ts';
import { useDockRequests } from './hooks/use-dock-requests.ts';
import { useAgentInventory } from './hooks/use-agent-inventory.ts';
import { useHashRoute } from './hooks/use-hash-route.ts';
import { useInterfacePreferences } from './hooks/use-interface-preferences.ts';
import { DRAWER_BELOW, useNarrowWindow } from './hooks/use-narrow-window.ts';

const sidebarHooks: SidebarHooks = {
  useT, useSidebar, useNarrowWindow, useSortableOrder, useSidebarDrop, useLearningWaiting, useUniquePanelIds, useRevealCurrent, useSidebarEmptyClickToggle,
};

export interface AppProps {
  readonly model: NavModel<PageContent>;
  readonly bridge: DifmBridge | undefined;
  readonly slots?: RendererSlots;
  readonly recovery?: RecoveryPort;
  readonly useDraftHook?: typeof useExampleDraft;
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
  return { setupModal, sample, setSample, openSetup: bridge?.setup ? setup.launch : undefined };
}

function showChat(bridge: DifmBridge['commands']) {
  const fallback = () => { openRoute('/' + HOME_PANEL_ID); };
  if (bridge) void bridge.navigate({ page: HOME_PANEL_ID }).catch(fallback);
  else fallback();
}

/** The sidebar names the open page's section; the page heading never repeats it above the title. */
export function App({ model: baseModel, bridge, slots, recovery = rendererRecovery, useDraftHook = useExampleDraft }: AppProps) {
  useWorkspaceModalFocus();
  const { model, types, error: taskNavError, saved } = useWorkspaceNav({ model: baseModel, bridge });
  useLegacyRoutes();
  const { chat, appData, calendar, commands, audio, recording, plugins, logins } = bridge ?? {};
  const presentation = useInterfacePreferences({ bridge: appData });
  useRouteAddress(commands?.resolveRouteAddress);
  const hash = usePageHash();
  const viewer = useViewerSession(hash, { ...bridge, files: bridge?.files && bindFilesActions(bridge.files) });
  const { fileViewer, hasFilePage } = fileWorkspaceState({ viewer, bridge });
  const { activeId, panel } = useActiveWorkspace(model);
  const sidebarId = sidebarActiveId(activeId, hash);
  const version = useAppVersion({ bridge });
  const inventory = useAgentInventory({ bridge: chat });
  const audioState = useAudioSettings({ audio, plugins });
  const { setupModal, openSetup, sample, setSample } = useWorkspaceSetup({ bridge, presentation });
  const chatPage = activeId === HOME_PANEL_ID;
  const dock = useChatDock(chatPage, fileViewer, commands, presentation.preferences.stopOnExit);
  const placement = useAssistantCorner();
  const showAssistant = useAssistantAction(chatPage, placement.apply, dock);
  const drawerOpen = useNarrowWindow({ below: DRAWER_BELOW }) && dock.dockOpen;
  const [approvalSlot, setApprovalSlot] = useState<HTMLDivElement | null>(null);
  const [secretsVersion, refreshSecrets] = useState(0);
  const meeting = useMeetingControls(recording, chatPage, dock.setDockOpen);
  const draftExample = useDraftHook(chatPage, dock.setDockOpen, setSample);
  return (
    <div className="difm-shell" data-wrap-tabs={presentation.preferences.wrapTabs}>
      <CommandPrompts bridge={commands} logins={logins} showAssistant={showAssistant} />
      <SkipLink />
      <div className="difm-workspace">
        <AppSidebar hooks={sidebarHooks} groups={model.groups} activeId={sidebarId} preferences={presentation.sidebar} calendar={calendar} viewingFile={fileViewer} version={version} />
        <main className="difm-main" data-chat-page={chatPage} data-dock-side={placement.side} id="main-content" tabIndex={-1}>
          <WorkspacePageColumn {...{ bridge, presentation, chatPage, drawerOpen, dock, placement }} approvalSlot={setApprovalSlot} slots={slots}
            keys={<PageBarKeys bridge={bridge} groups={model.groups} chatPage={chatPage} toggle={dock.toggle} draft={draftExample}
              managed={() => { if (activeId === 'secrets') refreshSecrets((current) => current + 1); }} />}>
            <WorkspaceContent {...{ activeId, panel, recovery, secretsVersion, viewer, hasFilePage, bridge, saved }} draftExample={chat ? draftExample : undefined}
              tasks={{ types, error: taskNavError }} settings={{ ...presentation, inventory, version, audioState, openSetup, slots }} />
          </WorkspacePageColumn>
          <WorkspaceChat shellBridge={bridge} bridge={chat} chatPage={chatPage} dock={dock} drawerOpen={drawerOpen} recovery={recovery}
            sample={sample} audio={audio} audioSettings={audioState.settings} inventory={inventory} history={presentation.history}
            meeting={meeting.composer} meetingReview={meeting.review} agentPluginsMode={presentation.preferences.agentPlugins} stopOnExit={presentation.stopOnExit} cliAccess={presentation.cliAccess}
            chatDisplay={{ ...presentation.preferences, save: presentation.saveChatDisplay }} approvalSlot={approvalSlot} noticeRef={setApprovalSlot} />
        </main>
        {presentation.saveError && <p role="status" className="difm-preference-status">{presentation.saveError}</p>}
        <LostNoteSaves />
      </div>
      {meeting.dialogs}{setupModal}
    </div>
  );
}

/** "Use this" on a labeled example: a new chat with the request drafted, beside the page. Nothing is sent or saved yet. */
function useExampleDraft(chatPage: boolean, setOpen: ReturnType<typeof useChatDock>['setDockOpen'], setSample: ReturnType<typeof useWorkspaceSetup>['setSample']) {
  return useCallback((prompt: string) => { setSample({ prompt }); if (!chatPage) setOpen(true); }, [chatPage, setOpen, setSample]);
}

function useAssistantAction(chatPage: boolean, move: ReturnType<typeof useAssistantCorner>['apply'],
  { showDock, flipDock }: Pick<ReturnType<typeof useChatDock>, 'showDock' | 'flipDock'>) {
  return useCallback((action: AssistantAction) => {
    if (chatPage) return;
    if (action.type === 'move') move(action.corner);
    else if (action.type === 'toggle') flipDock(action.byAgent);
    else showDock(action.type === 'open', action.byAgent);
  }, [chatPage, move, showDock, flipDock]);
}

// work-inbox: the old Inbox page; saved links open the Needs you tab on All Tasks.
const workspaceRouteAliases = new Map([...libraryRouteAliases, ['files', FILES_PANEL_ID], ['work-inbox', 'tasks']]);

function fileWorkspaceState({ viewer, bridge }: { viewer: ReturnType<typeof useViewerSession>; bridge?: DifmBridge }) {
  return { fileViewer: viewer.viewing && Boolean(bridge?.files), hasFilePage: Boolean(bridge?.files && (viewer.place || viewer.route)) };
}

const assistantDockSessionKey = 'difm.assistant.dock';

function restoreChatDockFocus(returnToFab: boolean, fabButton: HTMLButtonElement | null, assistantButton: HTMLButtonElement | null) {
  (returnToFab ? fabButton ?? assistantButton : assistantButton)?.focus();
}

function useChatDock(chatPage: boolean, fileViewer: boolean, commands: DifmBridge['commands'], stopOnExit?: boolean) {
  const assistantButton = useRef<HTMLButtonElement>(null);
  const fabButton = useRef<HTMLButtonElement>(null);
  const returnToFab = useRef(false);
  const wasOpen = useRef(false);
  const [dockOpen, setDockOpen] = useState(() => sessionStorage.getItem(assistantDockSessionKey) === 'open');
  useAssistantOpenEvents(setDockOpen);
  useEffect(() => { if (fileViewer) setDockOpen(true); }, [fileViewer]);
  const { showDock, flipDock, closeChat } = useDockRequests({ open: dockOpen && !chatPage, setOpen: setDockOpen, stopOnExit });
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
    else flipDock();
  }, [chatPage, commands, dockOpen, flipDock]);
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
  return { assistantButton, fabButton, dockOpen: dockOpen && !chatPage, toggle, closeChat, expandChat, setDockOpen, showDock, flipDock };
}

function useAssistantOpenEvents(setOpen: (open: boolean) => void) {
  useEffect(() => {
    const open = () => setOpen(true);
    window.addEventListener('difm:office-assist', open);
    window.addEventListener(openPageEventName, open);
    return () => {
      window.removeEventListener('difm:office-assist', open);
      window.removeEventListener(openPageEventName, open);
    };
  }, [setOpen]);
}

function useLegacyRoutes() {
  useEffect(() => {
    const redirect = () => {
      const hash = currentRouteHash();
      const route = legacyOfficeRoute(hash) ?? legacySettingsRoute(hash);
      if (route) replacePageHash(route);
    };
    redirect();
    return subscribeRouteAddress(redirect);
  }, []);
}

/** The page bar's search (command palette) and API keys buttons. */
function PageBarKeys({ bridge, managed, groups, chatPage, toggle, draft }: {
  bridge?: DifmBridge; managed: () => void; groups: NavModel<PageContent>['groups']; chatPage: boolean;
  toggle: ReturnType<typeof useChatDock>['toggle']; draft: ReturnType<typeof useExampleDraft>;
}) {
  return <>
    <CommandPaletteLauncher groups={groups} calendar={bridge?.calendar} commandBridge={Boolean(bridge?.commands)}
      newChat={bridge?.chat ? () => draft('') : undefined} toggleAssistant={chatPage ? undefined : () => toggle()} />
    {bridge?.apiKeys ? <ApiKeysLauncher bridge={bridge.apiKeys} openLink={bridge.chat.openPublicLink} managed={managed} /> : null}
  </>;
}
