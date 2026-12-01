import { parsePluginCredentialCards } from '@jini-ai/agent-plugins/connect';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { buildPluginCredentialForm } from '@jini-ai/ui/mcp-ui/credential-card';
import { z } from 'zod';
import { pluginId } from '../../contracts/plugins.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { requestPluginServerCredential } from './server-credential.ts';
import { credentialSaveId, secretCardApp, type SecretCards } from '../secret-cards.ts';
import type { PluginSecretRefs } from '../secret-refs.ts';
import type { DesktopSecrets } from '../secrets.ts';
import type { PluginPackages } from './packages.ts';

const parameters = z.strictObject({ pluginId, target: z.string().regex(/^[\w.-]{1,120}$/u) });

async function pluginCard({ packages, pluginId, target }: { packages: PluginPackages; pluginId: string; target: string }) {
  const raw = await packages.file({ id: pluginId, file: 'plugin.json' });
  const portable = parsePluginCredentialCards({ raw }, { onWarning: () => {} });
  if (!portable.ok) throw new ToolInputError({ message: 'The plugin credential cards are invalid.' });
  const declarations = portable.descriptors.length ? portable
    : parsePluginCredentialCards({ raw }, { identityNamespace: 'difm', onWarning: () => {} });
  if (!declarations.ok) throw new ToolInputError({ message: 'The plugin credential cards are invalid.' });
  return declarations.descriptors.find(({ providerId }) => providerId === target);
}

function declaredServer({ packages, pluginId, target, card }: {
  packages: PluginPackages; pluginId: string; target: string; card: Awaited<ReturnType<typeof pluginCard>>;
}) {
  if (card && card.saveKind !== 'agent-plugin-token') return;
  const server = card?.saveTarget ?? target;
  const candidate = packages.get({ id: pluginId }).mcpServers.find(({ name, bearer }) => name === server && bearer);
  if (candidate?.config?.transport === 'http') return { server, config: candidate.config };
}

function apiCard({ card }: { card: Awaited<ReturnType<typeof pluginCard>> }) {
  if (!card || (card.saveKind && card.saveKind !== 'api') || card.fields?.length) {
    throw new ToolInputError({ message: 'This plugin has no supported API-key card for that target.' });
  }
  return card;
}

function assertPluginRevision({ packages, pluginId, root }: { packages: PluginPackages; pluginId: string; root: string }) {
  if (!packages.enabled({ id: pluginId }) || packages.get({ id: pluginId }).root !== root) {
    throw new ToolInputError({ message: 'The plugin changed or was disabled. Open its credential card again.' });
  }
}

export function buildPluginCredentialTool({ packages, cards, secrets, pluginRefs, mcp }: {
  packages: PluginPackages; cards: SecretCards; secrets: DesktopSecrets; pluginRefs: PluginSecretRefs; mcp: ExternalMcp;
}): ToolRegistration {
  return {
    descriptor: { id: credentialSaveId, sideEffects: 'mints-token', metadata: { approval: { class: 'replace-secret', confirmation: 'direct', input: 'human-form' } },
      inputSchema: z.toJSONSchema(parameters),
      description: 'Open an installed agent plugin’s declared API-key or MCP bearer-token card. Pass only the plugin ID and credential target or MCP server name. The person enters the key directly in the card.' },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async (context, options) => {
      const input = parameters.safeParse(context.input);
      if (!input.success) throw new ToolInputError({ message: 'Provide a plugin ID and a declared credential target.' });
      const { pluginId, target } = input.data;
      if (!packages.enabled({ id: pluginId })) throw new ToolInputError({ message: 'Enable the agent plugin before saving a credential.' });
      const { root } = packages.get({ id: pluginId });
      const assertCurrent = () => assertPluginRevision({ packages, pluginId, root });
      const card = await pluginCard({ packages, pluginId, target });
      assertCurrent();
      const server = declaredServer({ packages, pluginId, target, card });
      if (server) {
        return requestPluginServerCredential({ pluginId, ...server, mcp, card, credentials: { cards, secrets }, context, options, assertCurrent });
      }
      const api = apiCard({ card });
      const reference = pluginRefs.get(input.data);
      if (reference) return { credentialId: reference };
      return cards.ask({ context, options, request: {
        form: buildPluginCredentialForm({ card: api, app: secretCardApp }),
        save: ({ value, signal }) => secrets.create({ label: `${pluginId} / ${api.label}`.slice(0, 120), value, attach: ({ id }) => {
          signal.throwIfAborted();
          assertCurrent();
          pluginRefs.add({ pluginId, target, id });
        } }),
      } });
    },
  };
}
