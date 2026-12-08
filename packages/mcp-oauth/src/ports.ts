import type { OAuthClient, OAuthTokenSet } from '@jini-ai/oauth';

export type McpOAuthCredentials = {
  client: OAuthClient;
  tokenEndpoint: string;
  resource?: string;
  tokens: OAuthTokenSet;
};

export type McpOAuthVault = {
  read: (input: { binding: string }) => Promise<{ revision: number; credentials: McpOAuthCredentials } | undefined>;
  save: (input: { binding: string; expectedRevision: number | null; credentials: McpOAuthCredentials; signal: AbortSignal }) => Promise<void>;
  clear: (input: { binding: string }) => void;
};
