import { z } from 'zod';
import type { ApiKeyCheck, ApiKeyRow } from './api-keys.ts';
import type { LoginFill, LoginTarget } from './logins.ts';

export const masterKeyEnv = 'DIFM_SECRETS_MASTER_KEY';
export const mcpVaultKeyEnv = 'DIFM_VAULT_KEY';
export const vaultKeyFiles = ['secrets-master.hex', 'app-vault-key.hex', 'vault.key'] as const;
export const vaultStdioEnvName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,79}$/).optional();

export type VaultReference = { id: string; expectedRevision?: number };
export type VaultActor = { actor: 'user' | 'agent' | 'system'; turn?: string; operationId?: string };
export type VaultDiagnostics = (input: { operation: string; error: unknown }) => void;

/** Only a host-selected credential consumer gets this port. Never expose it on RPC or to tools. */
export interface VaultCredentialUse {
  resolve(reference: VaultReference): Promise<string | undefined>;
}

/** Key rows are projected for the requested installed plugins, not the entire inventory. */
export interface VaultPluginStatus<Plugin> {
  (plugins: readonly Plugin[]): Promise<{ rows: ApiKeyRow[]; savedKeyIds: Set<string> }>;
}

export interface VaultMessagingConnection {
  credential(input: { id: string }): { connected: boolean; last4: string | null };
  request(input: { id: string; action: 'connect'; credential: string } | { id: string; action: 'disconnect' }): Promise<unknown>;
}

export interface VaultLoginDestination {
  (input: LoginFill, chatId: string, signal: AbortSignal): Promise<LoginTarget | undefined>;
}

export type VaultFastApiCredential = { protocol: 'anthropic' | 'openai' | 'google'; model: string; apiKey: string };
export interface VaultFastApiUse {
  resolve(model?: string): Promise<VaultFastApiCredential | undefined>;
}

export type VaultPublicProbe = (input: { url: string; headers: Record<string, string>; signal: AbortSignal }) => Promise<number>;
export type VaultKeyProbeResult = ApiKeyCheck;

/** Exact-origin grants. Origin validation is owned by the login command catalog. */
export interface VaultLoginGrants {
  allowed(): string[];
  permits(origin: string): boolean;
  permit(origin: string): void;
  revoke(origin: string): void;
}
