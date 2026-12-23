import type { DatabaseSync } from 'node:sqlite';
import { executeDdl, migrate } from '@jini-ai/db/migrate';
import type { VaultDiagnostics } from '@difm/contracts';

export type CardOutcome = 'saved' | 'closed' | 'failed';
/** How each answered card ended (card id and status only), so a reopened chat shows it after a restart too. */
export type CardOutcomes = {
  read(id: string): CardOutcome | undefined;
  write(id: string, outcome: CardOutcome): void;
};

export const rememberedOutcomeLimit = 256;

export function memoryCardOutcomes(): CardOutcomes {
  const rows = new Map<string, CardOutcome>();
  return { read: (id) => rows.get(id), write: (id, outcome) => {
    rows.set(id, outcome);
    if (rows.size > rememberedOutcomeLimit) rows.delete(rows.keys().next().value!);
  } };
}

/** A fixed message, and of the cause only SQLite's number: the thrown error could repeat the submitted value. */
function catalogOutcomeFailure(error: unknown) {
  const number = error instanceof Error && 'errcode' in error && typeof error.errcode === 'number' ? ` (SQLite ${error.errcode})` : '';
  return new Error(`Could not record how a credential card ended${number}.`);
}

/** A card's outcome is bookkeeping: a store that cannot write it must not make a saved key look unsaved. */
export function guardedCardOutcomes({ outcomes, report }: { outcomes: CardOutcomes; report: VaultDiagnostics }): CardOutcomes {
  const recent = memoryCardOutcomes();
  return {
    read: (id) => recent.read(id) ?? outcomes.read(id),
    write: (id, outcome) => {
      recent.write(id, outcome);
      try { outcomes.write(id, outcome); }
      catch (error) { report({ operation: 'vault.card-outcome', error: catalogOutcomeFailure(error) }); }
    },
  };
}

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

const checksum = '44137048201c437b51e41237a8f2a00011f4c65361f2cf9204d826604f5251c5';

export async function openCardOutcomes({ db, kernel }: { db: DatabaseSync; kernel: Kernel }): Promise<CardOutcomes> {
  await migrate({ kernel, ledgerTable: 'difm_secret_card_migrations', steps: [
    { id: '0001_card_outcomes', checksum, up: async (target: Kernel) => { await executeDdl({ kernel: target, ddl: `CREATE TABLE IF NOT EXISTS secret_card_outcomes (
  id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('saved','closed','failed'))
) STRICT;` }); } },
  ] }, { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
  const find = db.prepare('SELECT status FROM secret_card_outcomes WHERE id = ?');
  const put = db.prepare('INSERT OR REPLACE INTO secret_card_outcomes VALUES (?, ?)');
  return {
    read: (id) => find.get(id)?.['status'] as CardOutcome | undefined,
    write: (id, outcome) => { put.run(id, outcome); },
  };
}
