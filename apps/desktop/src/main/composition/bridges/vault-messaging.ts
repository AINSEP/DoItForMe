import { rememberSecret } from '../../../contracts/redaction.ts';
import type { Account, ChannelVault } from '@difm/messaging-notify';
import type { VaultContext } from '@jini-ai/core/contracts/vault';
import { openDesktopDatabase, type DatabaseDiagnostics } from '../../desktop-database.ts';
import { createDesktopVault } from '@difm/secrets-vault/adapters';
import { sqliteClient } from '../../sqlite-client.ts';

function openMessagingVault({ userData, scope, diagnostics }: { userData: string; scope: VaultContext; diagnostics?: DatabaseDiagnostics }) {
  // A separate handle to app.db keeps the vault's async transactions separate from synchronous app writers.
  const storage = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics });
  try {
    const vault = createDesktopVault({ ...storage, userData, sqliteClient, authorize: async ({ context }) => {
      if (context.workspaceId !== scope.workspaceId || context.kind !== scope.kind || context.ownerKey !== scope.ownerKey ||
        context.principalId !== scope.principalId || !('binding' in context) || !('binding' in scope) || context.binding !== scope.binding) {
        throw new Error('Messaging credential scope is unavailable.');
      }
    } });
    return { ...storage, vault };
  } catch (error) {
    storage.db.close();
    throw error;
  }
}

export function bindMessagingVault({ userData, id: provider, binding, diagnostics }: {
  userData: string; id: string; binding: string; diagnostics?: DatabaseDiagnostics;
}): ChannelVault & { close: () => void; last4: () => string | null } {
  const scope = { workspaceId: 'desktop', kind: 'vendor', ownerKey: `messaging:${provider}`, principalId: null, binding } as const satisfies VaultContext;
  const vaultId = ({ id }: Pick<Account, 'id'>) => `${provider}:${id}`;
  const { db, vault } = openMessagingVault({ userData, scope, diagnostics });
  const find = db.prepare(`SELECT id, label, revision, last4, token_length AS tokenLength FROM secrets_vault WHERE workspace_id = ? AND kind = ?
    AND owner_key = ? AND principal_id IS NULL AND binding = ? AND provider = ? LIMIT 1`);
  const current = () => find.get(scope.workspaceId, scope.kind, scope.ownerKey, scope.binding, provider) as
    { id: string; label: string; revision: number; last4: string | null; tokenLength: number | null } | undefined;
  return {
    last4: () => {
      const row = current();
      return (row?.tokenLength ?? 0) >= 12 ? row?.last4?.slice(-4) ?? null : null;
    },
    account: () => {
      const row = current();
      return row && { id: row.id.slice(provider.length + 1), label: row.label };
    },
    save: async ({ account, credential }) => {
      rememberSecret(credential);
      await vault.put({ ...scope, id: vaultId(account), label: account.label, provider, expectedRevision: null,
        meta: { credentialType: 'vendor', worksFor: [provider] }, payload: { token: credential }, hintToken: credential });
    },
    open: async ({ account }) => {
      const result = await vault.get({ ...scope, id: vaultId(account) }, { provider });
      const token = result?.payload?.['token'];
      if (typeof token !== 'string') return undefined;
      rememberSecret(token);
      return token;
    },
    remove: async ({ account }) => {
      const row = current();
      if (row?.id === vaultId(account)) await vault.delete({ ...scope, id: row.id, expectedRevision: row.revision });
    },
    close: () => db.close(),
  };
}
