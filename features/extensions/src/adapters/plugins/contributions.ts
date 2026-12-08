import { createHash } from 'node:crypto';
import { z } from 'zod';
import { pluginContributions } from '@difm/contracts';
import type { PluginContributions, PluginUi } from '@difm/contracts';

const manifest = z.object({ extensions: z.object({ difm: pluginContributions.optional() }).optional() });

export function readPluginContributions({ files }: { files: ReadonlyMap<string, Uint8Array> }, family: 'agent' | 'regular' = 'agent'): PluginContributions | undefined {
  const file = files.get(family === 'agent' ? 'plugin.json' : 'jini.plugin.json');
  return file ? manifest.parse(JSON.parse(Buffer.from(file).toString('utf8'))).extensions?.difm : undefined;
}

export function hashUiFiles(files: ReadonlyMap<string, Uint8Array>, ui?: PluginUi) {
  if (!ui) return;
  const entries = [...ui.widgets, ...ui.templates, ...ui.pages];
  const resources = new Set([
    ...entries.flatMap(({ previewAsset }) => previewAsset ? [previewAsset] : []),
    ...ui.pages.flatMap(({ artifact }) => artifact ? [artifact] : []),
    ...ui.templates.flatMap(({ viewSpec, skills }) => [viewSpec, ...skills]),
    ...ui.widgets.flatMap(({ runtime }) => runtime.kind === 'sandbox' ? [runtime.entry] : []),
  ]);
  return Object.fromEntries([...resources].map((name) => {
    const bytes = files.get(name);
    if (!bytes || bytes.length > 256 * 1024) throw new Error(`Invalid UI contribution resource ${name}.`);
    return [name, createHash('sha256').update(bytes).digest('hex')];
  }));
}
