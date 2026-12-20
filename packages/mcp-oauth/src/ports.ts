import type { IssuanceV2, SealedGrantRefreshDeps } from '@jini-ai/integrations/api-connections';
import type { OAuthClient, OAuthHttpPorts, OAuthTokenSet } from '@jini-ai/oauth';

export type McpOAuthCredentials = {
  client: OAuthClient;
  tokenEndpoint: string;
  resource?: string;
  tokens: OAuthTokenSet;
};

export type McpOAuthVault = {
  read: (input: { binding: string }) => Promise<{ revision: number; credentials: McpOAuthCredentials } | undefined>;
  save: (input: { binding: string; expectedRevision: number | null; credentials: McpOAuthCredentials; signal: AbortSignal }) => Promise<void>;
  grantRevision: (input: { binding: string }) => number;
  installGrant: (input: { binding: string; expectedRevision: number; issuance: McpOAuthIssuance; tokens: OAuthTokenSet; signal: AbortSignal }) => Promise<void>;
  useGrant: (input: GrantUse) => Promise<GrantResult>;
  clear: (input: { binding: string }) => void;
};

export type McpOAuthIssuance = Omit<IssuanceV2, 'schema' | 'key'>;
export type GrantUse = Pick<SealedGrantRefreshDeps, 'isDue' | 'checkEgress' | 'redeem'> & {
  binding: string;
  signal: AbortSignal;
  discovery?: OAuthHttpPorts & { legacyClientKind?: 'static'; discoveryUrl?: string };
};
export type GrantResult = { kind: 'legacy' } | { kind: 'empty' } | { kind: 'verified'; tokens: OAuthTokenSet };
