import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reportRendererFailure } from '@difm/chat/react';
import type { SortableOrderPort } from '@jini-ai/ui/sortable/react';
import { useI18n } from '@jini-ai/ui';
import { resolveLocale } from '../i18n/locales.ts';
import { useThemePreference } from '@jini-ai/ui/app-shell';
import { defaultInterfaceFont, displaySettings, type AppDataBridge, type DisplaySettings, type DisplayUpdates } from '../../contracts/app-data.ts';
import type { SidebarRequest, SidebarSection } from '../../contracts/sidebar.ts';
import { applyFont } from '../appearance.ts';
import { cliAccessKeys, sidebarRequestFor, type CliAccessKey } from '@difm/contracts';
import { fillNativePermissions } from '@jini-ai/agent-runtime/native-permissions';
import { LOCAL_HOST_DEFAULT_PERMISSIONS } from '@jini-ai/agent-runtime/native-tool-policy';
import { readLegacySidebar } from '../nav/sidebar-preferences.ts';
import { folderTreeWidth } from '../../contracts/file-layout.ts';
import { connectExamplesShown, loadExamplesShown } from '../examples/examples-state.ts';

export type InterfacePreference = 'wrapTabs' | 'aiErrorDetails';

function readLegacyDisplay(): DisplaySettings {
  const theme = displaySettings.shape.theme.safeParse(localStorage.getItem('difm.theme'));
  return {
    locale: 'system',
    font: defaultInterfaceFont,
    theme: theme.success ? theme.data : 'system',
    hideAssistantButton: localStorage.getItem('difm.interface.hideAssistantButton') !== 'false',
    wrapTabs: localStorage.getItem('difm.interface.wrapTabs') !== 'false',
    chatHistoryOpen: localStorage.getItem('difm-chat-history-open') !== 'false',
    ...readLegacySidebar(),
  };
}

/** Where the sidebar order lives: the profile database, changed only through the sidebar commands. */
function sidebarOrderPort(bridge: AppDataBridge): SortableOrderPort {
  const port: SortableOrderPort = {
    load: async () => (await bridge.readDisplay(readLegacyDisplay())).sidebarOrder,
    save: ({ command }) => bridge.changeSidebar(sidebarRequestFor(command)),
  };
  const subscribe = bridge.onDisplayChanged;
  return subscribe ? { ...port, subscribe: (listener) => subscribe({ listener }) } : port;
}

const themeStorage = { getItem: () => readLegacyDisplay().theme, setItem: () => {} };
const matchMedia = (query: string) => window.matchMedia(query);

/** Switches that show the host's saved value once it answers, never an optimistic one. */
const confirmedSwitches = ['stopOnExit', 'cliAccess'] as const;

function useSavedDisplay({ bridge }: { bridge: AppDataBridge | undefined }) {
  const [display, setDisplay] = useState(readLegacyDisplay);
  const revision = useRef(0);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState<(typeof confirmedSwitches)[number]>();
  const refresh = useCallback(async () => {
    const requested = ++revision.current;
    const stored = await bridge?.readDisplay(readLegacyDisplay());
    if (stored && requested === revision.current) setDisplay(stored);
  }, [bridge]);
  useEffect(() => {
    const read = () => {
      void refresh().catch(() => setSaveError('Could not load saved interface preferences.'));
    };
    read();
    const unsubscribe = bridge?.onDisplayChanged?.({ listener: read });
    return () => { revision.current++; unsubscribe?.(); };
  }, [bridge, refresh]);
  const save = (updates: DisplayUpdates) => {
    setSaveError('');
    revision.current++;
    // Show privacy changes only after the host confirms the saved value.
    const privacyChange = updates.aiErrorDetails !== undefined;
    const confirmed = confirmedSwitches.find((key) => updates[key] !== undefined);
    if (confirmed) setSaving(confirmed);
    if (!privacyChange && !confirmed) setDisplay((old) => ({
      ...old, ...updates,
      sidebarSections: { ...old.sidebarSections, ...updates.sidebarSections },
      sidebarItems: { ...old.sidebarItems, ...updates.sidebarItems },
      examplesShown: { ...old.examplesShown, ...updates.examplesShown },
    }));
    void bridge?.saveDisplay(updates).then(() => confirmed ? refresh() : undefined)
      .catch((error: unknown) => {
        reportRendererFailure(error, 'Save interface preferences');
        setSaveError('Could not save interface preferences.');
      }).finally(() => { if (confirmed) setSaving(undefined); });
  };
  const changeSidebar = async (request: SidebarRequest) => {
    setSaveError('');
    try {
      await bridge?.changeSidebar(request);
      await refresh();
      return true;
    } catch {
      setSaveError('Could not save sidebar order.');
      return false;
    }
  };
  return { display, save, saveError, changeSidebar, saving };
}

/** "Show examples" per page lives in app settings, so the lightbulb and the AI's examples.show stay in step. */
function useExamplesSetting(saved: DisplaySettings['examplesShown'], save: (updates: DisplayUpdates) => void) {
  const latest = useRef(save);
  useEffect(() => { latest.current = save; });
  useEffect(() => connectExamplesShown((page, shown) => latest.current({ examplesShown: { [page]: shown } })), []);
  useEffect(() => { loadExamplesShown(saved ?? {}); }, [saved]);
}

/** The chat's permission and stop switches, present only where the host can save them. */
function chatSwitchPorts({ bridge, display, saving, error, save }: {
  bridge: AppDataBridge | undefined; display: DisplaySettings; saving: (typeof confirmedSwitches)[number] | undefined;
  error: string | null; save: (updates: DisplayUpdates) => void;
}) {
  if (!bridge) return { stopOnExit: undefined, cliAccess: undefined };
  return {
    stopOnExit: { on: display.stopOnExit, busy: saving === 'stopOnExit', error,
      onChange: ({ on }: { on: boolean }) => save({ stopOnExit: on }) },
    // The dialog shows Jini's local-app default under the saved switches, as a typed turn applies them.
    cliAccess: { access: fillNativePermissions({ capabilityKeys: cliAccessKeys, enabled: LOCAL_HOST_DEFAULT_PERMISSIONS.enabled,
      capabilities: display.cliAccess as Record<CliAccessKey, boolean> | undefined }).capabilities, busy: saving === 'cliAccess', error,
      onChange: (cliAccess: NonNullable<DisplaySettings['cliAccess']>) => save({ cliAccess }) },
  };
}

export function useInterfacePreferences({ bridge }: { bridge: AppDataBridge | undefined }) {
  const { setLocale, t } = useI18n();
  const { display, save, saveError, changeSidebar, saving } = useSavedDisplay({ bridge });
  const [, setTheme] = useThemePreference({
    storage: themeStorage, storageKey: 'difm.theme', defaultPreference: 'system', matchMedia, root: document.documentElement,
  });
  useEffect(() => { setTheme(display.theme); }, [display.theme, setTheme]);
  useEffect(() => { applyFont(display.font); }, [display.font]);
  useEffect(() => {
    const sync = () => setLocale(resolveLocale(display.locale));
    sync();
    if (display.locale !== 'system') return;
    window.addEventListener('languagechange', sync);
    return () => window.removeEventListener('languagechange', sync);
  }, [display.locale, setLocale]);
  const orderPort = useMemo(() => bridge && sidebarOrderPort(bridge), [bridge]);
  useExamplesSetting(display.examplesShown, save);
  const changePreference = ({ name, value }: { name: InterfacePreference; value: boolean }) => save({ [name]: value });
  return { preferences: display, changePreference, saveError: saveError && t(saveError),
    ...chatSwitchPorts({ bridge, display, saving, error: saveError ? t(saveError) : null, save }),
    onLocaleChange: (locale: DisplaySettings['locale']) => save({ locale }),
    onFontChange: (font: DisplaySettings['font']) => save({ font }),
    onThemeChange: (theme: DisplaySettings['theme']) => save({ theme }),
    saveChatDisplay: (updates: Pick<DisplayUpdates, 'chatDoneLine' | 'chatThinking' | 'chatToolCalls' | 'agentPlugins'>) => save(updates),
    onAgentPluginsChange: (agentPlugins: NonNullable<DisplaySettings['agentPlugins']>) => save({ agentPlugins }),
    sidebar: {
      collapsed: display.sidebarCollapsed ?? false,
      filesPinned: display.sidebarFilesPinned ?? false,
      setFilesPinned: (sidebarFilesPinned: boolean) => save({ sidebarFilesPinned }),
      sections: display.sidebarSections ?? {},
      items: display.sidebarItems ?? {},
      setItem: (id: string, visible: boolean) => save({ sidebarItems: { [id]: visible } }),
      orderPort,
      changeOrder: bridge ? changeSidebar : undefined,
      setCollapsed: (sidebarCollapsed: boolean) => save({ sidebarCollapsed }),
      setSection: (section: SidebarSection, open: boolean) => save({ sidebarSections: { [section]: open } }),
    },
    folderTree: {
      width: display.folderTreeWidth ?? folderTreeWidth.initial,
      setWidth: (folderTreeWidth: number) => save({ folderTreeWidth }),
    },
    history: { open: display.chatHistoryOpen, toggle: () => save({ chatHistoryOpen: !display.chatHistoryOpen }) },
  };
}
