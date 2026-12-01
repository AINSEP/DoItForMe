import type { ToolExecutionContext, ToolExecutionOptions } from '@jini-ai/core';
import type { PluginCredentialCard } from '@jini-ai/core/contracts/credentials';
import { applyPluginCredentialCard } from '@jini-ai/ui/mcp-ui/credential-card';
import type { McpSourceInput } from '../../contracts/external-mcp.ts';
import { assertBearerToken, mcpTokenForm, type CredentialTools } from '../external-mcp-elicitation.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { secretCardApp } from '../secret-cards.ts';

export async function requestPluginServerCredential({ pluginId, server, config, mcp, credentials, context, options, card, assertCurrent }: {
  pluginId: string; server: string; config: Extract<McpSourceInput, { transport: 'http' }>; mcp: ExternalMcp;
  card?: PluginCredentialCard; credentials: CredentialTools; context: ToolExecutionContext; options?: ToolExecutionOptions; assertCurrent: () => void;
}) {
  const connection = { pluginId, server, config };
  const id = mcp.pluginServerId(connection);
  const credentialId = mcp.credentialRef({ id });
  if (credentialId) return { credentialId };
  const { cards, secrets } = credentials;
  const result = await cards.ask({ context, options, request: {
    form: applyPluginCredentialCard({ card, form: mcpTokenForm(config), app: secretCardApp }),
    save: ({ value, signal }) => {
      assertBearerToken({ value });
      return secrets.create({ label: `${config.label} (${id.slice(0, 8)})`, value, attach: ({ id: credentialId }) => {
        signal.throwIfAborted();
        assertCurrent();
        mcp.stagePluginServer(connection);
        mcp.attachCredential({ id, credentialId }, { onlyIfEmpty: true });
      } });
    },
  } });
  if (result.credentialId && !context.signal.aborted) await mcp.check({ id }).catch(() => {});
  return result;
}
