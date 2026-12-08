import type { VaultCredentialUse } from '@difm/contracts';
import type { DesktopSecrets, PluginSecretRefs } from '@difm/secrets-vault/adapters';

export type { PluginSecretRefs };
export type VaultStatusReader = Pick<DesktopSecrets, 'list'>;
export type VaultStatusUse = VaultStatusReader & VaultCredentialUse;
export type VaultScopedWrites = Pick<DesktopSecrets, 'create' | 'delete'> & VaultCredentialUse;

export function vaultReferenceUse(secrets: VaultCredentialUse): VaultCredentialUse {
  return { resolve: secrets.resolve };
}

export function vaultStatusUse(secrets: VaultStatusUse): VaultStatusUse {
  return { ...vaultReferenceUse(secrets), list: secrets.list };
}

export function vaultScopedWrites(secrets: VaultScopedWrites): VaultScopedWrites {
  return { ...vaultReferenceUse(secrets), create: secrets.create, delete: secrets.delete };
}
