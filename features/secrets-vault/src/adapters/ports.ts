import type { SqliteClient } from '@jini-ai/core/contracts/storage';
import type { DatabaseSync } from 'node:sqlite';
import type { VaultActor, VaultDiagnostics } from '@difm/contracts';

export type VaultSqlite = (input: { db: DatabaseSync; file: string }) => SqliteClient;
export type VaultRedaction = {
  /** `owner` is a user secret's record id; omit it only for app-minted values that always redact. */
  rememberSecret(value: string | undefined, owner?: string): void;
  forgetSecret(owner: string): void;
  redactSecrets(input: { input: string }, options?: { exactSecrets?: readonly string[]; policy?: 'exact-only' }): string;
};
export type VaultTrash = {
  live: string;
  move(id: string, actor: VaultActor): void;
};
export type VaultRuntime = { redaction: VaultRedaction; report: VaultDiagnostics };
