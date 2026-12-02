import { z } from 'zod';
import { pluginCatalogs } from '../../contracts/plugin-i18n.ts';

const manifest = z.object({ extensions: z.object({ difm: z.object({ i18n: z.unknown() }).optional() }).optional() });

export function readPluginCatalogs(raw: unknown) {
  const value = manifest.safeParse(raw).data?.extensions?.difm?.i18n;
  return pluginCatalogs.safeParse(value).data;
}

export function readAgentPluginCatalogs(files: ReadonlyMap<string, Buffer>) {
  const file = files.get('plugin.json');
  return file && readPluginCatalogs(JSON.parse(file.toString('utf8')));
}
