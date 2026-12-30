import { useI18n } from '@jini-ai/ui';
import { pluginMessage, type PluginCatalogs } from '../../contracts/plugin-i18n.ts';
import { interpolate } from './index.ts';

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
