import type { VaultFastApiUse } from '@difm/contracts';
import type { FastApiKeys } from '@difm/secrets-vault/adapters';

export { omitDesktopVaultKey } from '@difm/secrets-vault/adapters';
export { credentialPrincipalId } from '@difm/secrets-vault';
export type ChatVaultKeys = VaultFastApiUse & Pick<FastApiKeys, 'engine' | 'supports' | 'openCodeKey'>;

export type { CredentialRequests } from '@difm/secrets-vault/tools';
