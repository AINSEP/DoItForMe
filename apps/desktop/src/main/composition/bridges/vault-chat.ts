import type { VaultFastApiUse } from '@difm/contracts';
import type { FastApiKeys } from '@difm/secrets-vault/adapters';

export { omitDesktopVaultKey, credentialPrincipalId } from '@difm/secrets-vault/adapters';
export type ChatVaultKeys = VaultFastApiUse & Pick<FastApiKeys, 'engine' | 'supports'>;

export type { CredentialRequests } from '@difm/secrets-vault/tools';
