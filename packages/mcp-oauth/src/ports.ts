import type { Clock } from '@jini-ai/core/primitives';
import type { OAuthClient, OAuthFetch, OAuthRandomBytes, OAuthTokenSet, OAuthUrlGuard, startLoopbackAuthorizationReceiver } from '@jini-ai/oauth';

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

export type McpOAuthPorts = ({
  identity: { clientDisplayName: string; softwareId: string };
  resourceUrl: string;
  registration?: {
    authorizationEndpoint: string;
    tokenEndpoint: string;
    scopes: string[];
    client: () => Promise<OAuthClient>;
  };
} | {
  binding: string;
  provider: {
    authorizationEndpoint: string;
    tokenEndpoint: string;
    scopes: readonly string[];
    authorizationParameters: Readonly<Record<string, string>>;
    client: () => Promise<OAuthClient>;
  };
}) & {
  guard: OAuthUrlGuard;
  fetchFn: OAuthFetch;
  clock: Clock;
  randomBytesFn: OAuthRandomBytes;
  listen: typeof startLoopbackAuthorizationReceiver;
  openBrowser: (input: { url: string }) => Promise<void>;
  vault: McpOAuthVault;
};
