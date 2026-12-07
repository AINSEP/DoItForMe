import type { VaultCredentialUse } from '@difm/contracts';

export type VaultCredentialFixture = {
  use: VaultCredentialUse;
  create(input: { label: string; value: string }): Promise<string>;
  rotate(input: { id: string; expectedRevision: number; value: string }): Promise<void>;
  delete(input: { id: string; expectedRevision: number }): Promise<boolean>;
  close(): void | Promise<void>;
};

