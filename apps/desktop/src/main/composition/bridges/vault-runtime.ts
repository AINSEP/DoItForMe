import { createDesktopSecrets as createStorage, loadFastApiKeys, createSecretCards, bindPluginSecretRefs, openCardOutcomes } from '@difm/secrets-vault/adapters';
import type { VaultDiagnostics } from '@difm/contracts';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { forgetSecret, rememberSecret, redactSecrets } from '../../../contracts/redaction.ts';
import { sqliteClient } from '../../sqlite-client.ts';
import type { TrashService } from './admin-storage.ts';
import { registerVaultTrash, vaultTrash } from './vault-admin.ts';

type Storage = Pick<Parameters<typeof createStorage>[0], 'db' | 'file' | 'userData' | 'env'>;

export function createDesktopSecrets({ trash, report = () => {}, ...storage }: Storage & { trash?: TrashService; report?: VaultDiagnostics }) {
  const secrets = createStorage({ ...storage, sqliteClient, redaction: { rememberSecret, forgetSecret, redactSecrets }, report, trash: trash && vaultTrash(trash) });
  if (trash) registerVaultTrash(storage.db, trash, { forget: forgetSecret, restore: async (id) => {
    try { await secrets.primeRedaction({ id }); await secrets.logins.read(id); }
    catch (error) { report({ operation: 'vault.restore-redaction', error }); }
  } });
  return secrets;
}

export async function startVault({ bundledDir, report, ...storage }: Storage & { trash: TrashService; bundledDir: string; report: VaultDiagnostics }) {
  const secrets = createDesktopSecrets({ ...storage, report });
  await secrets.loadRedactionSecrets();
  await secrets.logins.primeRedaction().catch((error: unknown) => report({ operation: 'vault.prime-logins', error }));
  const fastApi = await loadFastApiKeys({ db: storage.db, bundledDir, secrets });
  const outcomes = await openCardOutcomes({ db: storage.db, kernel: sqliteKernel({ source: sqliteClient({ db: storage.db, file: storage.file }) }) });
  return { secrets, fastApi, pluginRefs: bindPluginSecretRefs({ db: storage.db }), cards: createSecretCards({ outcomes, report }) };
}
