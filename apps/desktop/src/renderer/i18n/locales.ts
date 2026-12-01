import { resolveSystemLocale } from '@jini-ai/ui';
import type { DisplaySettings } from '../../contracts/app-data.ts';

export const locales = { en: 'English', es: 'Español' } as const;
export const fallbackLocale = 'en';

export function resolveLocale(preference: DisplaySettings['locale']) {
  if (preference && preference !== 'system') return preference;
  return resolveSystemLocale({ languages: navigator.languages, supportedLocales: Object.keys(locales) }) ?? fallbackLocale;
}
