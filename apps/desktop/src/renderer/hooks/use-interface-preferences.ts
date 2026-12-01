import { useEffect, useRef, useState } from 'react';
import { useThemePreference } from '@jini-ai/ui/app-shell';
import { displaySettings, type AppDataBridge, type DisplaySettings } from '../../contracts/app-data.ts';

export type InterfacePreference = 'hideAssistantButton' | 'wrapTabs';

function readLegacyDisplay(): DisplaySettings {
  const theme = displaySettings.shape.theme.safeParse(localStorage.getItem('difm.theme'));
  return {
    theme: theme.success ? theme.data : 'system',
    hideAssistantButton: localStorage.getItem('difm.interface.hideAssistantButton') !== 'false',
    wrapTabs: localStorage.getItem('difm.interface.wrapTabs') !== 'false',
    chatHistoryOpen: localStorage.getItem('difm-chat-history-open') !== 'false',
  };
}

const themeStorage = { getItem: () => readLegacyDisplay().theme, setItem: () => {} };
const matchMedia = (query: string) => window.matchMedia(query);

function useSavedDisplay({ bridge }: { bridge: AppDataBridge | undefined }) {
  const [display, setDisplay] = useState(readLegacyDisplay);
  const changes = useRef<Partial<DisplaySettings>>({});
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    let current = true;
    void bridge?.readDisplay(readLegacyDisplay()).then((stored) => {
      if (current) setDisplay({ ...stored, ...changes.current });
    }).catch(() => { if (current) setSaveError('Could not load saved interface preferences.'); });
    return () => { current = false; };
  }, [bridge]);
  const save = (updates: Partial<DisplaySettings>) => {
    changes.current = { ...changes.current, ...updates };
    setDisplay((old) => ({ ...old, ...updates }));
    void bridge?.saveDisplay(updates).catch(() => setSaveError('Could not save interface preferences.'));
  };
  return { display, save, saveError };
}

export function useInterfacePreferences({ bridge }: { bridge: AppDataBridge | undefined }) {
  const { display, save, saveError } = useSavedDisplay({ bridge });
  const [theme, setTheme] = useThemePreference({
    storage: themeStorage, storageKey: 'difm.theme', defaultPreference: 'system', matchMedia, root: document.documentElement,
  });
  useEffect(() => { setTheme(display.theme); }, [display.theme, setTheme]);
  const changePreference = ({ name, value }: { name: InterfacePreference; value: boolean }) => save({ [name]: value });
  return { preferences: display, changePreference, theme, saveError,
    onThemeChange: (theme: DisplaySettings['theme']) => save({ theme }),
    history: { open: display.chatHistoryOpen, toggle: () => save({ chatHistoryOpen: !display.chatHistoryOpen }) },
  };
}
