import type { McpServerConfig } from '@jini-ai/agent-plugins/lifecycle';
import { z } from 'zod';
import { mcpSourceInput, type McpSourceInput } from '../../contracts/external-mcp.ts';
import type { InstalledPackage } from '../../contracts/plugins.ts';
import type { McpSource } from '../external-mcp-store.ts';

export const higgsfieldPluginId = 'higgsfield-media';
export const higgsfieldEndpoint = 'https://mcp.higgsfield.ai/mcp';
const higgsfieldHost = new URL(higgsfieldEndpoint).hostname;
const cards = z.object({ extensions: z.object({ jini: z.object({
  credentialCards: z.array(z.object({ target: z.string(), title: z.string().max(80), saveKind: z.string() })),
}) }) });

type PluginServer = InstalledPackage['mcpServers'][number];

export function higgsfieldConnectCard({ id, name, config, manifest }: {
  id: string; name: string; config: McpServerConfig; manifest: unknown;
}): PluginServer | undefined {
  if (id !== higgsfieldPluginId || name !== 'higgsfield') return;
  if (config.type !== 'streamable-http' || config.url !== higgsfieldEndpoint || config.authMode !== 'oauth') return;
  if (config.tokenAuth || Object.keys(config.headers ?? {}).length) return;
  const card = readHiggsfieldCard({ manifest, id });
  if (!card) return;
  return { name, config: mcpSourceInput.parse({ label: 'Higgsfield', transport: 'http', url: config.url }),
    connectCard: { title: card.title, description: 'Sign in to Higgsfield in your browser. Generation uses your workspace credits.' } };
}

function readHiggsfieldCard({ manifest, id }: { manifest: unknown; id: string }) {
  const parsed = cards.safeParse(manifest);
  if (!parsed.success) return;
  return parsed.data.extensions.jini.credentialCards.find(({ target, saveKind }) => target === id && saveKind === 'oauth');
}

export function isHiggsfieldHosted({ config }: { config: McpSourceInput }) {
  return config.transport === 'http' && new URL(config.url).hostname.replace(/\.$/, '') === higgsfieldHost;
}

export function usesHiggsfieldOAuth({ pluginId, config }: McpSource) {
  return pluginId === higgsfieldPluginId && config.transport === 'http' && config.url === higgsfieldEndpoint;
}
