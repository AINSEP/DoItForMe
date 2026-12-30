import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import type { McpSessionPort, RemoteToolResult } from '@jini-ai/mcp/federation';
import { z } from 'zod';
import type { ExternalMcp } from './external-mcp.ts';
export type CredentialTools = {
  ask: (input: {
    context: ToolExecutionContext; options?: ToolExecutionOptions; id: string; label: string; url: string;
    attach: (input: { id: string; signal: AbortSignal }) => void;
  }) => Promise<string | undefined>;
};
type Connection = Pick<ExternalMcp, 'attachCredential' | 'credentialRef'>;
type Call = Parameters<McpSessionPort['callTool']>[0];
const request = z.strictObject({ difmElicitation: z.strictObject({ kind: z.literal('bearer-token') }) });

function supportsReference({ schema }: { schema: unknown }) {
  const shape = schema as { properties?: { credentialId?: { type?: string; 'x-difm-credential'?: string } } } | null;
  const field = shape?.properties?.credentialId;
  return field?.type === 'string' && field['x-difm-credential'] === 'bearer-token';
}

export function assertBearerToken({ value }: { value: string }) {
  if (!/^[\x21-\x7e]+$/.test(value)) throw new Error('Enter a valid bearer token.');
}

async function askForMcpToken({ credentials, mcp, source, context, options, checkTarget }: {
  credentials: CredentialTools; mcp: Connection; source: { id: string; label: string; url: string };
  context: ToolExecutionContext; options?: ToolExecutionOptions; checkTarget: () => void;
}) {
  const { id, label, url } = source;
  return credentials.ask({ context, options, id, label, url, attach: ({ id: credentialId, signal }) => {
    signal.throwIfAborted();
    checkTarget();
    mcp.attachCredential({ id, credentialId }, { onlyIfEmpty: true });
  } });
}

function isCredentialRequest({ result }: { result: RemoteToolResult }) {
  return result.isError === true && request.safeParse(result.structuredContent).success;
}

export async function callWithCredential({ call, source, schema, readOnly, send, credentials, mcp, context, options, check, checkTarget }: {
  call: Call; source: { id: string; config: { transport: string; label: string; url?: string } }; schema: unknown; readOnly: boolean;
  send: (input: Call) => Promise<RemoteToolResult>; credentials?: CredentialTools; mcp: Connection;
  context: ToolExecutionContext; options?: ToolExecutionOptions; check: () => void; checkTarget: () => void;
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
    context, options, checkTarget });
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
