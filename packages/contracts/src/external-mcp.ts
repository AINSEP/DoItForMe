import { z } from 'zod';
import { secretId } from './secrets.js';
import { vaultStdioEnvName } from './vault.js';

const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const label = z.string().trim().min(1).max(80);
const common = { label };
export const mcpSourceInput = z.discriminatedUnion('transport', [
  z.strictObject({ ...common, transport: z.literal('http'), url: z.url().max(2048).refine((value) => {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash) return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
  }, 'Use HTTPS or a loopback HTTP URL without credentials, a query, or a fragment.') }),
  z.strictObject({ ...common, transport: z.literal('stdio'), command: z.string().trim().min(1).max(1024).regex(/^[^\0\r\n]+$/),
    args: z.array(z.string().max(4096).regex(/^[^\0]*$/)).max(32) }),
]);

export const mcpSourceId = z.strictObject({ id: identifier });
export const mcpToolInput = mcpSourceId.extend({ tool: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/) });
export const mcpGrantInput = mcpToolInput.extend({ grant: z.enum(['read', 'write']).nullable() });
export type McpGrantInput = z.infer<typeof mcpGrantInput>;
export const mcpCredentialInput = mcpSourceId.extend({
  credentialId: secretId.nullable(),
  envName: vaultStdioEnvName,
});
export type McpCredentialInput = z.infer<typeof mcpCredentialInput>;
export type McpSourceInput = z.infer<typeof mcpSourceInput>;
/** Whether a call to an advertised tool only reads. It decides receipts and unattended reads, never whether the tool may run. */
export type McpToolAccess = 'read' | 'write';

/** Why the last connection check failed, as a fixed reason (never the server's own text, which may echo secrets). */
export type McpFailure = {
  readonly reason: 'timeout' | 'not-found' | 'stopped' | 'http' | 'unreadable' | 'unreachable' | 'unknown';
  readonly seconds?: number;
  readonly status?: number;
} | {
  readonly reason: 'catalog-budget';
  readonly code: 'MCP_CATALOG_BUDGET';
  readonly message: string;
};

export type McpSourceView = {
  pluginManaged?: boolean;
  readonly id: string;
  readonly label: string;
  readonly transport: McpSourceInput['transport'];
  /** The address of an owner-added HTTP server. The schema keeps credentials and queries out of it. */
  readonly url?: string;
  readonly status: 'ready' | 'checking' | 'disabled' | 'offline' | 'sign-in-required' | 'stale';
  readonly verifiedAt?: string;
  readonly failure?: McpFailure;
  readonly toolsStale?: boolean;
  readonly pluginOAuth?: true;
  readonly credential?: { id: string; envName?: string };
  readonly tools: readonly { name: string; description: string; access: McpToolAccess; grant?: McpGrantInput['grant'] }[];
};

export const MCP_CHANNELS = {
  list: 'difm:mcp:list',
  add: 'difm:mcp:add',
  check: 'difm:mcp:check',
  credential: 'difm:mcp:credential',
  grant: 'difm:mcp:grant',
  remove: 'difm:mcp:remove',
} as const;

export interface ExternalMcpBridge {
  list: () => Promise<readonly McpSourceView[]>;
  add: (input: McpSourceInput) => Promise<void>;
  check: (input: { id: string }) => Promise<void>;
  credential: (input: McpCredentialInput) => Promise<void>;
  grant: (input: McpGrantInput) => Promise<void>;
  remove: (input: { id: string }) => Promise<void>;
}
