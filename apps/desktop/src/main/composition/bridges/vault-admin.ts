import type { DatabaseSync } from 'node:sqlite';
import { liveRecord, type TrashService, registerTrashTable } from './admin-storage.ts';
import type { VaultActor } from '@difm/contracts';

export { masterKeyEnv, mcpVaultKeyEnv, vaultKeyFiles } from '@difm/contracts';

export function vaultTrash(trash: TrashService) {
  return { live: liveRecord('secret', 'secrets_vault.id'), move: (id: string, actor: VaultActor) => { trash.move('secret', [id], actor); } };
}

/** Trash forgets a credential's remembered values; restore re-reads it once the row is live again. */
export function registerVaultTrash(db: DatabaseSync, trash: TrashService, redaction?: { forget(id: string): void; restore(id: string): Promise<void> }) {
  registerTrashTable(trash, 'secret', db, 'secrets_vault', {
    remove: (id) => { redaction?.forget(id); },
    restore: (id) => { if (redaction) queueMicrotask(() => void redaction.restore(id)); },
    title: "CASE WHEN owner_key = 'desktop-website-logins' THEN substr(label, 1, length(label) - 39) ELSE label END",
    kind: "CASE WHEN owner_key = 'desktop-website-logins' THEN 'Website login' ELSE 'Saved credential' END", ownerOnlyRestore: true,
  });
}
