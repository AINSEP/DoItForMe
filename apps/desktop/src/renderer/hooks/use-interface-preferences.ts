import { useState } from 'react';

export type InterfacePreference = 'hideAssistantButton' | 'wrapTabs';

function preferenceKey({ name }: { name: InterfacePreference }) {
  return `difm.interface.${name}`;
}

export function useInterfacePreferences() {
  const [preferences, setPreferences] = useState(() => ({
    hideAssistantButton: localStorage.getItem(preferenceKey({ name: 'hideAssistantButton' })) !== 'false',
    wrapTabs: localStorage.getItem(preferenceKey({ name: 'wrapTabs' })) !== 'false',
  }));
  function changePreference({ name, value }: { name: InterfacePreference; value: boolean }) {
    localStorage.setItem(preferenceKey({ name }), String(value));
    setPreferences((current) => ({ ...current, [name]: value }));
  }
  return { preferences, changePreference };
}
