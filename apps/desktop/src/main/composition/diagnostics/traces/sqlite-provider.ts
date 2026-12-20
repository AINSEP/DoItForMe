import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { withOwnedKernelTransaction } from '@jini-ai/db/kernel';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from '../../../sqlite-client.ts';
import type { SqliteTraceDiagnostic } from '@jini-ai/provider-plugins/observability-sqlite-trace/server';
import type { AiTraceSink } from '@jini-ai/core/contracts/ai-trace';
import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';
import { createPluginContributionCapture, createPluginContributionRegistry, createPluginProviderHost,
  type PluginManifest, type PluginProviderLease } from '@jini-ai/plugins/host';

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

async function contributions() {
  const manifestUrl = import.meta.resolve('@jini-ai/provider-plugins/observability-sqlite-trace');
  const manifest: PluginManifest = JSON.parse(await readFile(new URL(manifestUrl), 'utf8'));
  const entry = new URL('server/index.mjs', manifestUrl);
  // Keep the literal package edge visible to the boundary scanner and verify that exact module.
  if (entry.href !== import.meta.resolve('@jini-ai/provider-plugins/observability-sqlite-trace/server')) {
    throw new Error('SQLite trace plugin entry mismatch.');
  }
  verifyTraceEntry(manifest, await readFile(entry));
  const { default: plugin } = await import('@jini-ai/provider-plugins/observability-sqlite-trace/server');
  const capture = createPluginContributionCapture({ manifest });
  plugin.definition.setup({ providers: capture.providers });
  const registry = createPluginContributionRegistry({});
  // The provider-only capture has no route or tool handlers that need SDK capabilities.
  registry.replace({ contributions: capture.seal({ sdk: {} as Parameters<typeof capture.seal>[0]['sdk'] }) });
  return registry;
}

function validateMethods(...methods: string[]) {
  return ({ provider }: { provider: unknown }) => {
    if (!provider || typeof provider !== 'object' || !methods.every((key) => typeof Reflect.get(provider, key) === 'function')) {
      return 'Invalid SQLite trace port.';
    }
    return undefined;
  };
}

export type TraceOptions = { path: string; scenario: string; commit: string; exactSecrets: readonly string[]; onFailure: (input: SqliteTraceDiagnostic) => void };

export async function openSqliteProvider({ path, scenario, commit, exactSecrets, onFailure }: TraceOptions) {
  const host = createPluginProviderHost({ contributions: await contributions(), contracts: [
    { contract: 'ai_trace', validate: validateMethods('record', 'flush') },
    { contract: 'observability', validate: validateMethods('trackOperation', 'activeTraceIds', 'reportError', 'trackAgentRun',
      'metric', 'trackRequest', 'trackDbQuery', 'trackOutboundCall') },
  ] });
  const leases: PluginProviderLease[] = [];
  const initialize = async (contract: string) => {
    const lease = await host.initialize({ contract, id: 'sqlite_trace', input: { path, app: 'DoItForMe', scenario, commit } },
      { factoryOptions: { open: openTraceConnection, exactSecrets, onFailure } });
    if (!lease) throw new Error('SQLite trace provider unavailable.');
    leases.push(lease);
    return lease.port;
  };
  const close = async () => {
    try { await Promise.allSettled(leases.splice(0).map((lease) => lease.dispose({}))); }
    finally { await host.dispose({}); }
  };
  try {
    const sink = await initialize('ai_trace') as AiTraceSink;
    const port = await initialize('observability') as ObservabilityPort;
    return { sink, port, close };
  } catch (error) {
    await close();
    throw error;
  }
}
