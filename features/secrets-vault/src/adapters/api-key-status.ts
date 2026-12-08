import type { DatabaseSync } from 'node:sqlite';
import type { VaultSummary } from '@jini-ai/core/contracts/vault';
import type { ApiKeyCheck, ApiKeyStatus, VaultDiagnostics, VaultPublicProbe } from '@difm/contracts';
import type { ApiKeyProbe } from '../core/api-key-providers.ts';

type ProbePorts = { probePublicHttps: VaultPublicProbe; report: VaultDiagnostics };

export function bindApiKeyChecks({ db, ...ports }: ProbePorts & { db: DatabaseSync }) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_api_key_checks (
    id TEXT PRIMARY KEY REFERENCES secrets_vault(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('connected', 'invalid'))
  ) STRICT`);
  const read = db.prepare('SELECT status FROM desktop_api_key_checks WHERE id = ? AND revision = ?');
  const update = db.prepare(`INSERT INTO desktop_api_key_checks (id, revision, status)
    SELECT id, revision, ? FROM secrets_vault WHERE id = ? AND revision = ?
    ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, status = excluded.status`);
  return {
    status: (row: VaultSummary | undefined): ApiKeyStatus => {
      if (!row) return 'missing';
      const result = read.get(row.id, row.revision) as { status: 'connected' | 'invalid' } | undefined;
      return result?.status ?? 'saved';
    },
    test: async ({ row, probe, value }: { row: VaultSummary; probe: ApiKeyProbe; value: string }): Promise<ApiKeyCheck> => {
      const status = await testApiKey({ probe, value }, ports);
      if (status !== 'unavailable') update.run(status, row.id, row.revision);
      return status;
    },
  };
}

async function testApiKey({ probe, value }: { probe: ApiKeyProbe; value: string }, { probePublicHttps, report }: ProbePorts): Promise<ApiKeyCheck> {
  try {
    const status = await probePublicHttps({ url: probe.url,
      headers: { ...probe.headers, [probe.header]: (probe.prefix ?? '') + value }, signal: AbortSignal.timeout(8_000) });
    if ((probe.invalidStatuses ?? [401, 403]).includes(status)) return 'invalid';
    return status >= 200 && status < 300 ? 'connected' : 'unavailable';
  } catch (error) { report({ operation: 'vault.probe-key', error }); return 'unavailable'; }
}
