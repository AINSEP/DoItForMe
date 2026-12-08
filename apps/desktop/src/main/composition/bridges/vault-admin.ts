import type { DatabaseSync } from 'node:sqlite';
import { liveRecord, type TrashService } from '../../trash/service.ts';
import { registerTrashTable } from './admin-storage.ts';
import type { VaultActor } from '@difm/contracts';

export { masterKeyEnv, mcpVaultKeyEnv, vaultKeyFiles } from '@difm/contracts';

export function vaultTrash(trash: TrashService) {
  return { live: liveRecord('secret', 'secrets_vault.id'), move: (id: string, actor: VaultActor) => { trash.move('secret', [id], actor); } };
}

export function registerVaultTrash(db: DatabaseSync, trash: TrashService) {
  registerTrashTable(trash, 'secret', db, 'secrets_vault', {
    title: "CASE WHEN owner_key = 'desktop-website-logins' THEN substr(label, 1, length(label) - 39) ELSE label END",
    kind: "CASE WHEN owner_key = 'desktop-website-logins' THEN 'Website login' ELSE 'Saved credential' END", ownerOnlyRestore: true,
  });
}
