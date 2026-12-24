import { z } from 'zod';

export const pluginCatalogs = z.record(
  z.string().regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/iu).max(40),
  z.record(z.string().min(1).max(4000), z.string().min(1).max(4000))
    .refine((messages) => Object.keys(messages).length <= 256),
).refine((catalogs) => Object.keys(catalogs).length <= 24);

export type PluginCatalogs = z.infer<typeof pluginCatalogs>;

/** A plugin's own text in the person's language, then its English; undefined when it has none. */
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
