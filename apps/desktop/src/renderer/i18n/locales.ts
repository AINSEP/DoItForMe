import { resolveSystemLocale } from '@jini-ai/ui';
import type { DisplaySettings } from '../../contracts/app-data.ts';

import { locales } from '@difm/contracts';

export { locales };
export const fallbackLocale = 'en';

export function resolveLocale(preference: DisplaySettings['locale']) {
  if (preference && preference !== 'system') return preference;
  return resolveSystemLocale({ languages: navigator.languages, supportedLocales: Object.keys(locales) }) ?? fallbackLocale;
}
