import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reportRendererFailure } from '@difm/chat/react';
import type { SortableOrderPort } from '@jini-ai/ui/sortable/react';
import { useI18n } from '@jini-ai/ui';
import { resolveLocale } from '../i18n/locales.ts';
import { useThemePreference } from '@jini-ai/ui/app-shell';
import { defaultInterfaceFont, displaySettings, type AppDataBridge, type DisplaySettings, type DisplayUpdates } from '../../contracts/app-data.ts';
import type { SidebarRequest, SidebarSection } from '../../contracts/sidebar.ts';
import { applyFont } from '../appearance.ts';
import { sidebarRequestFor } from '@difm/contracts';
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

function useSavedDisplay({ bridge }: { bridge: AppDataBridge | undefined }) {
  const [display, setDisplay] = useState(readLegacyDisplay);
  const revision = useRef(0);
  const [saveError, setSaveError] = useState('');
  const [savingStopOnExit, setSavingStopOnExit] = useState(false);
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
    const stopOnExitChange = updates.stopOnExit !== undefined;
    if (stopOnExitChange) setSavingStopOnExit(true);
    if (!privacyChange && !stopOnExitChange) setDisplay((old) => ({
      ...old, ...updates,
      sidebarSections: { ...old.sidebarSections, ...updates.sidebarSections },
      sidebarItems: { ...old.sidebarItems, ...updates.sidebarItems },
      examplesShown: { ...old.examplesShown, ...updates.examplesShown },
    }));
    void bridge?.saveDisplay(updates).then(() => stopOnExitChange ? refresh() : undefined)
      .catch((error: unknown) => {
        reportRendererFailure(error, 'Save interface preferences');
        setSaveError('Could not save interface preferences.');
      }).finally(() => { if (stopOnExitChange) setSavingStopOnExit(false); });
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
  return { display, save, saveError, changeSidebar, savingStopOnExit };
}

/** "Show examples" per page lives in app settings, so the lightbulb and the AI's examples.show stay in step. */
function useExamplesSetting(saved: DisplaySettings['examplesShown'], save: (updates: DisplayUpdates) => void) {
  const latest = useRef(save);
  useEffect(() => { latest.current = save; });
  useEffect(() => connectExamplesShown((page, shown) => latest.current({ examplesShown: { [page]: shown } })), []);
  useEffect(() => { loadExamplesShown(saved ?? {}); }, [saved]);
}

export function useInterfacePreferences({ bridge }: { bridge: AppDataBridge | undefined }) {
  const { setLocale, t } = useI18n();
  const { display, save, saveError, changeSidebar, savingStopOnExit } = useSavedDisplay({ bridge });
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
    stopOnExit: bridge && { on: display.stopOnExit, busy: savingStopOnExit,
      error: saveError ? t(saveError) : null, onChange: ({ on }: { on: boolean }) => save({ stopOnExit: on }) },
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
