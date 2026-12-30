import { parsePluginCredentialCards } from '@jini-ai/agent-plugins/connect';
import { z } from 'zod';
import type { InstalledPackage } from '@difm/contracts';

export function pluginCredentialCards(raw: string) {
  const onWarning = () => {};
  const portable = parsePluginCredentialCards({ raw }, { onWarning });
  const declarations = portable.ok && !portable.descriptors.length
    ? parsePluginCredentialCards({ raw }, { identityNamespace: 'difm', onWarning }) : portable;
  if (!declarations.ok) {
    throw Object.assign(new Error('The plugin credential cards are invalid: ' + declarations.reason), { code: 'DIFM_PLUGIN_CARDS' });
  }
  return declarations.descriptors;
}

const aliases = z.object({ extensions: z.object({
  difm: z.object({ credentialAliases: z.array(z.string().trim().min(1).max(80)).max(16).optional() }).optional(),
}).optional() });

function credentialAliases(raw: string) {
  return aliases.safeParse(JSON.parse(raw)).data?.extensions?.difm?.credentialAliases ?? [];
}

export async function readPluginCredentials({ packages, pluginId }: { packages: { get(input: { id: string }): Pick<InstalledPackage, 'family' | 'files'>; file(input: { id: string; file: string }): Promise<string> }; pluginId: string }) {
  const { family, files } = packages.get({ id: pluginId });
  const file = family === 'agent' ? 'plugin.json' : 'jini.plugin.json';
  // A skill-only agent package can have no manifest to declare credentials.
  if (family === 'agent' && !files.includes(file)) return { cards: [], aliases: [] };
  const raw = await packages.file({ id: pluginId, file });
  return { cards: pluginCredentialCards(raw), aliases: family === 'agent' ? credentialAliases(raw) : [] };
}

// Treat a bearer placeholder as a request for a vault reference. Never expand
// environment variables or forward manifest headers, even the client label.
export function declaresBearerKey(headers: Readonly<Record<string, string>>) {
  const entries = Object.entries(headers);
  const auth = entries.filter(([name]) => name.toLowerCase() === 'authorization');
  return auth.length === 1 && /^Bearer \$\{[A-Z_][A-Z0-9_]*\}$/iu.test(auth[0]?.[1] ?? '') &&
    entries.every(([name, value]) => name.toLowerCase() === 'authorization' ||
      (name.toLowerCase() === 'x-client-name' && /^[\w .-]{1,80}$/u.test(value)));
}
