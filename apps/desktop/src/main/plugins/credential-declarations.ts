import { parsePluginCredentialCards } from '@jini-ai/agent-plugins/connect';
import { z } from 'zod';
import type { PluginPackages } from './packages.ts';

export function pluginCredentialCards(raw: string) {
  const onWarning = () => {};
  const portable = parsePluginCredentialCards({ raw }, { onWarning });
  const declarations = portable.ok && !portable.descriptors.length
    ? parsePluginCredentialCards({ raw }, { identityNamespace: 'difm', onWarning }) : portable;
  if (!declarations.ok) throw new Error('The plugin credential cards are invalid.');
  return declarations.descriptors;
}

const aliases = z.object({ extensions: z.object({
  difm: z.object({ credentialAliases: z.array(z.string().trim().min(1).max(80)).max(16).optional() }).optional(),
}).optional() });

function credentialAliases(raw: string) {
  return aliases.safeParse(JSON.parse(raw)).data?.extensions?.difm?.credentialAliases ?? [];
}

export async function readPluginCredentials({ packages, pluginId }: { packages: PluginPackages; pluginId: string }) {
  const { family } = packages.get({ id: pluginId });
  const raw = await packages.file({ id: pluginId, file: family === 'agent' ? 'plugin.json' : 'jini.plugin.json' });
  return { cards: pluginCredentialCards(raw), aliases: family === 'agent' ? credentialAliases(raw) : [] };
}
