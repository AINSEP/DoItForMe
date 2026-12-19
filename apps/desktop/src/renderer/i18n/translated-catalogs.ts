/// <reference types="vite/client" />
import { SETTINGS_DIALOG_DICTIONARIES } from '@jini-ai/ui';
import { locales } from './locales.ts';

type Entry = { text: string; source: string };
const files = import.meta.glob<Record<string, Entry>>('./translations/*/*.json', { eager: true, import: 'default' });

// The provider supplies interpolation and English fallback. Hashes are checked offline in gates.
export const translatedCatalogs: Record<string, Record<string, string>> = Object.fromEntries(
  Object.keys(locales).map((locale) => [locale, { ...SETTINGS_DIALOG_DICTIONARIES[locale] }]),
);
for (const [file, entries] of Object.entries(files)) {
  const locale = file.split('/')[2];
  const dictionary = locale && translatedCatalogs[locale];
  if (dictionary) for (const [key, entry] of Object.entries(entries)) dictionary[key] = entry.text;
}
