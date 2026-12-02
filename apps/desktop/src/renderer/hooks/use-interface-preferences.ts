import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@jini-ai/ui';
import { resolveLocale } from '../i18n/locales.ts';
import { useThemePreference } from '@jini-ai/ui/app-shell';
import { displaySettings, type AppDataBridge, type DisplaySettings, type SidebarSection } from '../../contracts/app-data.ts';
import { readLegacySidebar } from '../nav/sidebar-preferences.ts';

export type InterfacePreference = 'wrapTabs';

function readLegacyDisplay(): DisplaySettings {
  const theme = displaySettings.shape.theme.safeParse(localStorage.getItem('difm.theme'));
  return {
    locale: 'system',
    theme: theme.success ? theme.data : 'system',
    hideAssistantButton: localStorage.getItem('difm.interface.hideAssistantButton') !== 'false',
    wrapTabs: localStorage.getItem('difm.interface.wrapTabs') !== 'false',
    chatHistoryOpen: localStorage.getItem('difm-chat-history-open') !== 'false',
    ...readLegacySidebar(),
  };
}

const themeStorage = { getItem: () => readLegacyDisplay().theme, setItem: () => {} };
const matchMedia = (query: string) => window.matchMedia(query);

function useSavedDisplay({ bridge }: { bridge: AppDataBridge | undefined }) {
  const [display, setDisplay] = useState(readLegacyDisplay);
  const revision = useRef(0);
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    let current = true;
    const refresh = () => {
      const requested = ++revision.current;
      void bridge?.readDisplay(readLegacyDisplay()).then((stored) => {
        if (current && requested === revision.current) setDisplay(stored);
      }).catch(() => { if (current) setSaveError('Could not load saved interface preferences.'); });
    };
    refresh();
    const unsubscribe = bridge?.onDisplayChanged?.({ listener: refresh });
    return () => { current = false; unsubscribe?.(); };
  }, [bridge]);
  const save = (updates: Partial<DisplaySettings>) => {
    setSaveError('');
    revision.current++;
    setDisplay((old) => ({
      ...old, ...updates,
      sidebarSections: { ...old.sidebarSections, ...updates.sidebarSections },
    }));
    void bridge?.saveDisplay(updates).catch(() => setSaveError('Could not save interface preferences.'));
  };
  return { display, save, saveError };
}

export function useInterfacePreferences({ bridge }: { bridge: AppDataBridge | undefined }) {
  const { setLocale, t } = useI18n();
  const { display, save, saveError } = useSavedDisplay({ bridge });
  const [theme, setTheme] = useThemePreference({
    storage: themeStorage, storageKey: 'difm.theme', defaultPreference: 'system', matchMedia, root: document.documentElement,
  });
  useEffect(() => { setTheme(display.theme); }, [display.theme, setTheme]);
  useEffect(() => {
    const sync = () => setLocale(resolveLocale(display.locale));
    sync();
    if (display.locale !== 'system') return;
    window.addEventListener('languagechange', sync);
    return () => window.removeEventListener('languagechange', sync);
  }, [display.locale, setLocale]);
  const changePreference = ({ name, value }: { name: InterfacePreference; value: boolean }) => save({ [name]: value });
  return { preferences: display, changePreference, theme, saveError: saveError && t(saveError),
    onLocaleChange: (locale: DisplaySettings['locale']) => save({ locale }),
    onThemeChange: (theme: DisplaySettings['theme']) => save({ theme }),
    sidebar: {
      collapsed: display.sidebarCollapsed ?? false,
      sections: display.sidebarSections ?? {},
      setCollapsed: (sidebarCollapsed: boolean) => save({ sidebarCollapsed }),
      setSection: (section: SidebarSection, open: boolean) => save({ sidebarSections: { [section]: open } }),
    },
    history: { open: display.chatHistoryOpen, toggle: () => save({ chatHistoryOpen: !display.chatHistoryOpen }) },
  };
}
