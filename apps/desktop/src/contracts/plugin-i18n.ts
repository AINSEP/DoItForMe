import { z } from 'zod';

export const pluginCatalogs = z.record(
  z.string().regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/iu).max(40),
  z.record(z.string().min(1).max(4000), z.string().min(1).max(4000))
    .refine((messages) => Object.keys(messages).length <= 256),
).refine((catalogs) => Object.keys(catalogs).length <= 24);

export type PluginCatalogs = z.infer<typeof pluginCatalogs>;
