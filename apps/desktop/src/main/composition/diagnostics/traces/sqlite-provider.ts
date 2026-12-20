import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { withOwnedKernelTransaction } from '@jini-ai/db/kernel';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from '../../../sqlite-client.ts';
import type { SqliteTraceDiagnostic } from '@jini-ai/provider-plugins/observability-sqlite-trace/server';
import { loadPackagedProviderPlugins } from '@jini-ai/plugins/host/node';
import type { PluginManifest } from '@jini-ai/plugins/host';
import { openSqliteTrace } from '@jini-ai/provider-plugins/observability-sqlite-trace/load';

type Statement = { sql: string; params?: readonly (string | number | bigint | null | Uint8Array)[] };

/** Only for a privately owned connection whose caller serializes work across awaits. */
export function openTraceConnection({ path }: { path: string }) {
  const db = new DatabaseSync(path, { timeout: 2000 });
  const kernel = sqliteKernel({ source: sqliteClient({ db, file: path }) });
  return {
    exec: ({ sql }: Statement) => db.exec(sql),
    run: ({ sql, params = [] }: Statement) => Number(db.prepare(sql).run(...params).changes),
    query: ({ sql, params = [] }: Statement) => db.prepare(sql).all(...params),
    transaction: <T>({ work }: { work: () => T | Promise<T> }) => withOwnedKernelTransaction({ kernel, work: async () => work() }),
    close: () => { if (db.isOpen) db.close(); },
  };
}

export function verifyTraceEntry(manifest: PluginManifest, bytes: Uint8Array) {
  const digest = 'sha256-' + createHash('sha256').update(bytes).digest('hex');
  if (manifest.integrity?.['server/index.mjs'] !== digest) throw new Error('SQLite trace plugin integrity mismatch.');
}

async function verifiedManifestPath() {
  const manifestUrl = import.meta.resolve('@jini-ai/provider-plugins/observability-sqlite-trace');
  const manifest: PluginManifest = JSON.parse(await readFile(new URL(manifestUrl), 'utf8'));
  const entry = new URL('server/index.mjs', manifestUrl);
  // Keep the literal package edge visible to the boundary scanner and verify that exact module.
  if (entry.href !== import.meta.resolve('@jini-ai/provider-plugins/observability-sqlite-trace/server')) {
    throw new Error('SQLite trace plugin entry mismatch.');
  }
  verifyTraceEntry(manifest, await readFile(entry));
  return fileURLToPath(manifestUrl);
}

export type TraceOptions = { path: string; scenario: string; commit: string; exactSecrets: readonly string[]; onFailure: (input: SqliteTraceDiagnostic) => void };

export async function openSqliteProvider({ path, scenario, commit, exactSecrets, onFailure }: TraceOptions) {
  // The provider-only capture has no route or tool handlers that need SDK capabilities.
  const { aiTrace, observability, close } = await openSqliteTrace({
    settings: { path, app: 'DoItForMe', scenario, commit },
    // The default opener sets WAL before checking the schema. Refused trace files must stay byte-for-byte intact.
    loadProviders: (request, { factoryOptions }) => loadPackagedProviderPlugins(request, {
      factoryOptions: { ...factoryOptions, open: openTraceConnection },
    }),
  }, { manifestPath: await verifiedManifestPath(), exactSecrets, onFailure: (_error, event) => onFailure(event) });
  return { sink: aiTrace, port: observability, close };
}
