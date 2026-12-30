import { nativeDatabase } from '../../desktop-database.ts';
import { sqliteClient } from '../../sqlite-client.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ObservabilityStoreOpener, StorageProbe } from '@jini-ai/core/contracts/observability-module';
import { createObservabilityServer, createStartupStepRecorder } from '@jini-ai/observability/server';
import { openDefaultLocalTrace } from '@jini-ai/provider-plugins/observability-sqlite-trace/default';
import { createSqliteStorageProbe, openSqliteTraceDatabase, openSqliteTraceReadConnection } from '@jini-ai/provider-plugins/observability-sqlite-trace/load';

const traceRetention = { maxAgeMs: 60 * 24 * 60 * 60 * 1_000, maxBytes: 250 * 1024 * 1024 };

const openStore: ObservabilityStoreOpener = (input, options) => openDefaultLocalTrace(input, {
  ...options, retention: traceRetention, open: openSqliteTraceDatabase, openReader: openSqliteTraceReadConnection,
});

export function startObservability({ userData, version, role, exactSecrets }: {
  userData: string; version: string; role: 'main' | 'site-server'; exactSecrets: string[];
}) {
  let probe: StorageProbe | undefined;
  const server = createObservabilityServer({ appName: 'Do It For Me', dataDir: userData, openStore }, {
    role, store: { appVersion: version, capture: 'metadata', recordAiCost: true, exactSecrets,
      onFailure: () => console.warn('[difm] Could not write local observability data.') },
    warnings: { storage: { read: () => probe?.read() ?? [] } },
  });
  const fatal = (error: Error) => server.fatal?.reportFatal({ error, crash: {
    kind: 'process_crash', crashId: randomUUID(), at: Date.now(), role, launchId: null,
    appVersion: version, reason: 'uncaught_exception', exitCode: null,
  } });
  return {
    server,
    startupSpanSink: createStartupStepRecorder({ port: server.recorder.observability, now: Date.now }),
    bindDatabase: (db: DatabaseSync, file: string) => {
      const native = nativeDatabase(db);
      const { prepare: statement } = sqliteClient({ db: native, file });
      probe = createSqliteStorageProbe({ databases: [{ name: 'app', db: {
        query: ({ sql }) => native.isOpen ? statement(sql).all() as Record<string, unknown>[] : [],
      } }] });
    },
    monitorFatal: () => {
      process.on('uncaughtExceptionMonitor', fatal);
      return () => process.off('uncaughtExceptionMonitor', fatal);
    },
  };
}
