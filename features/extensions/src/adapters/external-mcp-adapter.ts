import type { FederationDeps, McpBearerTokenSupplier, RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import type { McpSource } from './external-mcp-store.ts';

export type McpConnectionAdapter = {
  authorize: (source: McpSource) => Promise<void>;
  bearerFor: (source: McpSource) => McpBearerTokenSupplier | undefined;
  configured?: (source: McpSource) => boolean;
  forget: (source: McpSource) => void;
  cancel: (input: { pluginId: string }) => void;
  requiresWrite: (input: { source: McpSource; tool: RemoteToolDescriptor }) => boolean;
  policy: (source: McpSource) => Pick<FederationDeps, 'hostConfirmation' | 'confirmCall'>;
  close: () => Promise<void>;
};
