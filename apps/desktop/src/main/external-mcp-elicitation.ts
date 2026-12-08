import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import type { McpSessionPort, RemoteToolResult } from '@jini-ai/mcp/federation';
import { z } from 'zod';
import type { ExternalMcp } from './external-mcp.ts';
import { secretCardApp, tokenField, type SecretCards } from './composition/bridges/vault-cards.ts';
import type { VaultScopedWrites } from './composition/bridges/vault-ports.ts';

export type CredentialTools = { cards: SecretCards; secrets: Pick<VaultScopedWrites, 'create'> };
type Call = Parameters<McpSessionPort['callTool']>[0];
const request = z.strictObject({ difmElicitation: z.strictObject({ kind: z.literal('bearer-token') }) });

function supportsReference({ schema }: { schema: unknown }) {
  const shape = schema as { properties?: { credentialId?: { type?: string; 'x-difm-credential'?: string } } } | null;
  const field = shape?.properties?.credentialId;
  return field?.type === 'string' && field['x-difm-credential'] === 'bearer-token';
}

export function mcpTokenForm({ label, url }: { label: string; url: string }) {
  return {
    app: secretCardApp, title: `API key for ${label}`,
    description: `Save an API key for ${new URL(url).origin}. DoItForMe will send it to this MCP server as a bearer token.`,
    fields: [tokenField], submitLabel: 'Save key',
  };
}

export function assertBearerToken({ value }: { value: string }) {
  if (!/^[\x21-\x7e]+$/.test(value)) throw new Error('Enter a valid bearer token.');
}

async function askForMcpToken({ credentials, mcp, source, context, options, check }: {
  credentials: CredentialTools; mcp: ExternalMcp; source: { id: string; label: string; url: string };
  context: ToolExecutionContext; options?: ToolExecutionOptions; check: () => void;
}) {
  const { id, label, url } = source;
  const { cards, secrets } = credentials;
  const result = await cards.ask({ context, options, request: {
    form: mcpTokenForm({ label, url }),
    save: ({ value, signal }) => {
      assertBearerToken({ value });
      return secrets.create({ label: `${label} (${id.slice(0, 8)})`, value, attach: ({ id: credentialId }) => {
        signal.throwIfAborted();
        check();
        mcp.attachCredential({ id, credentialId }, { onlyIfEmpty: true });
      } });
    },
  } });
  return result.credentialId;
}

function isCredentialRequest({ result }: { result: RemoteToolResult }) {
  return result.isError === true && request.safeParse(result.structuredContent).success;
}

export async function callWithCredential({ call, source, schema, readOnly, send, credentials, mcp, context, options, check }: {
  call: Call; source: { id: string; config: { transport: string; label: string; url?: string } }; schema: unknown; readOnly: boolean;
  send: (input: Call) => Promise<RemoteToolResult>; credentials?: CredentialTools; mcp: ExternalMcp;
  context: ToolExecutionContext; options?: ToolExecutionOptions; check: () => void;
}): Promise<RemoteToolResult> {
  const { id, config } = source;
  const url = elicitationUrl({ config, schema });
  if (!credentials || !url) return send(call);
  const attached = mcp.credentialRef({ id });
  if (attached) return send(withReference({ call, id: attached }));
  if (Object.hasOwn(call.arguments ?? {}, 'credentialId')) throw new ToolInputError({ message: 'This server has no assigned credential.' });
  const result = await send(call);
  if (!isCredentialRequest({ result })) return result;
  const credentialId = await askForMcpToken({ credentials, mcp, source: { id, label: source.config.label, url },
    context, options, check });
  if (!credentialId) return { isError: true, content: [{ type: 'text', text: 'No credential was saved.' }] };
  check();
  if (!readOnly) return { structuredContent: { credentialId, retryRequired: true } };
  return send(withReference({ call, id: credentialId }));
}

function elicitationUrl({ config, schema }: { config: { transport: string; url?: string }; schema: unknown }) {
  return config.transport === 'http' && supportsReference({ schema }) ? config.url : undefined;
}

function withReference({ call, id }: { call: Call; id: string }): Call {
  return { ...call, arguments: { ...call.arguments, credentialId: id } };
}
