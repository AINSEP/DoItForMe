import { describeFailure } from '../core/tool-failure.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { assertMcpCatalogBudget, redactData, redactSecrets, rememberSecret } from '@difm/contracts';
import type { Logger } from '@jini-ai/core/primitives';
import type { McpSessionPort } from '@jini-ai/mcp/federation';
import type { McpCredentials } from './external-mcp-store.ts';
import type { VaultCredentialUse } from '@difm/contracts';

export type ConnectionSecrets = {
  refs: McpCredentials;
  secrets: VaultCredentialUse;
};

export async function readMcpToken({ credentials, id, env }: {
  credentials?: ConnectionSecrets; id: string; env: boolean;
}) {
  if (!credentials) return undefined;
  const reference = credentials.refs.get({ id });
  if (!reference) return undefined;
  try {
    const value = await credentials.secrets.resolve({ id: reference.id });
    if (!value || (!env && !/^[\x21-\x7e]+$/.test(value))) throw new Error();
    const current = credentials.refs.get({ id });
    if (!current || current.id !== reference.id || current.envName !== reference.envName) throw new Error();
    rememberSecret(value);
    return { value, envName: reference.envName };
  } catch (error) {
    throw describeFailure(error, 'Could not unlock the MCP credential.');
  }
}

export function scrubCredentialValues<T>({ result, exactSecrets }: { result: T; exactSecrets: string[] }): T {
  if (!exactSecrets.length || result === undefined) return result;
  const serialized = JSON.stringify(result);
  return JSON.parse(serialized.replace(/"(?:[^"\\]|\\.)*"/g, (literal) =>
    JSON.stringify(redactSecrets({ input: JSON.parse(literal) as string }, { exactSecrets, policy: 'exact-only' })))) as T;
}

type McpCall = McpSessionPort['callTool'];

function guardToolCall({ session, active, token }: {
  session: McpSessionPort; active: AsyncLocalStorage<string[]>; token?: string;
}): McpSessionPort['callTool'] {
  return (input, options) => {
    const exactSecrets = token === undefined ? [] : [token];
    return active.run(exactSecrets, async () => {
      try { return scrubCredentialValues({ result: await session.callTool(input, options), exactSecrets }); }
      catch (error) {
        if (!exactSecrets.length) throw error;
        const detail = error instanceof Error ? error.message : 'The MCP tool call failed.';
        throw new Error(redactSecrets({ input: detail }, { exactSecrets, policy: 'exact-only' }));
      }
    });
  };
}

export function createMcpResponseGuard() {
  const active = new AsyncLocalStorage<string[]>();
  const trackBearer = (value: string | undefined) => {
    if (value) active.getStore()?.push(value);
    return value;
  };
  const readBearer = ({ credentials, id }: { credentials?: ConnectionSecrets; id: string }) =>
    readMcpToken({ credentials, id, env: false }).then((token) => trackBearer(token?.value));
  const guard = ({ session, token }: { session: McpSessionPort; token?: string }): McpSessionPort => ({
    listTools: () => {
      const exactSecrets = token === undefined ? [] : [token];
      return active.run(exactSecrets, async () => {
        const tools = await session.listTools();
        assertMcpCatalogBudget(tools);
        return redactData(tools, { exactSecrets, policy: 'exact-only' });
      });
    },
    callTool: guardToolCall({ session, active, token }),
    close: (input) => session.close(input),
  });
  return { readBearer, trackBearer, guard };
}

// Transport diagnostics can include provider-controlled protocol details.
export const mcpLogger: Logger = {
  info: () => {},
  warn: () => console.warn('[difm] External MCP transport warning. Secret values omitted.'),
  error: () => console.error('[difm] External MCP transport error. Secret values omitted.'),
};
