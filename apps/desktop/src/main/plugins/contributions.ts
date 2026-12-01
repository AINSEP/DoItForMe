import { z } from 'zod';
import { pluginContributions } from '../../contracts/plugin-contributions.ts';

const manifest = z.object({ extensions: z.object({ difm: pluginContributions.optional() }).optional() });

export function readPluginContributions({ files }: { files: ReadonlyMap<string, Buffer> }) {
  const file = files.get('plugin.json');
  return file ? manifest.parse(JSON.parse(file.toString('utf8'))).extensions?.difm : undefined;
}
