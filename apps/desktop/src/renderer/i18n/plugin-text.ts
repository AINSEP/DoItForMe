import { useI18n } from '@jini-ai/ui';
import type { PluginCatalogs } from '../../contracts/plugin-i18n.ts';
import { interpolate } from './index.ts';

export function pluginMessage(catalogs: PluginCatalogs | undefined, locale: string, key: string) {
  if (!catalogs) return;
  const [language] = locale.split('-');
  const priority = [locale, language, 'en'];
  for (const tag of priority) {
    const match = Object.keys(catalogs).find((candidate) => candidate.toLowerCase() === tag?.toLowerCase());
    const catalog = match && catalogs[match];
    if (catalog && Object.hasOwn(catalog, key)) return catalog[key];
  }
}

export function pluginTranslator(catalogs: PluginCatalogs | undefined, { locale, t }: Pick<ReturnType<typeof useI18n>, 'locale' | 't'>) {
  const translate: typeof t = (key, values) => {
    const message = pluginMessage(catalogs, locale, key);
    return message === undefined ? t(key, values) : interpolate(message, values);
  };
  return translate;
}

export function usePluginText(catalogs: PluginCatalogs | undefined) {
  return pluginTranslator(catalogs, useI18n());
}
