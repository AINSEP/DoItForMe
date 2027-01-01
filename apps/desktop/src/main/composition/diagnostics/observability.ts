import { scheduleReasons } from '@difm/scheduler/sqlite';
import { knownSecretValues, redactSecrets } from '@difm/contracts';
import type { ObservabilityReader } from '@jini-ai/core/contracts/observability-module';
import { nativeDatabase } from '../../desktop-database.ts';
import { sqliteClient } from '../../sqlite-client.ts';
import { isStorageFullError } from '@jini-ai/core/primitives';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ObservabilitySignalSink, ObservabilityStoreOpener, StorageProbe } from '@jini-ai/core/contracts/observability-module';
import { createObservabilityServer, createStartupStepRecorder } from '@jini-ai/observability/server';
import { openDefaultLocalTrace } from '@jini-ai/provider-plugins/observability-sqlite-trace/default';
import { createSqliteStorageProbe, openSqliteTraceDatabase, openSqliteTraceReadConnection } from '@jini-ai/provider-plugins/observability-sqlite-trace/load';


const traceRetention = { maxAgeMs: 60 * 24 * 60 * 60 * 1_000, maxBytes: 250 * 1024 * 1024 };

const openStore: ObservabilityStoreOpener = (input, options) => openDefaultLocalTrace(input, {
  ...options, retention: traceRetention, open: openSqliteTraceDatabase, openReader: openSqliteTraceReadConnection,
});

function reportWriteFailure({ error }: { error: unknown }) {
  // Local trace failures can contain private event data. Report only the storage condition.
  console.warn(isStorageFullError({ error })
    ? '[difm] Storage is full. Could not write local observability data.'
    : '[difm] Could not write local observability data.', error instanceof Error ? 'error' : 'rejection');
}

function withJobReasons(reader: ObservabilityReader, database: () => DatabaseSync | undefined, exactSecrets: string[]) {
  const read = reader.readJobs;
  if (!read) return reader;
  const readJobs: typeof read = async query => {
    const page = await read(query);
    const db = database();
    const ids = page.rows.filter(row => row.queue === 'schedule' && row.errorCode).map(row => row.jobId);
    if (!ids.length || !db?.isOpen) return page;
    const reasons = scheduleReasons(db, ids);
    const secrets = [...knownSecretValues(), ...exactSecrets];
    const rows = page.rows.map(row => {
      const input = row.queue === 'schedule' && reasons.get(row.jobId);
      return input ? { ...row, reason: redactSecrets({ input }, { redactPii: true, exactSecrets: secrets }) } : row;
    });
    return { ...page, rows };
  };
  return { ...reader, readJobs };
}

export function startObservability({ userData, version, role, exactSecrets, localProductAnalytics = true }: {
  userData: string; version: string; role: 'main' | 'site-server'; exactSecrets: string[]; localProductAnalytics?: boolean;
}) {
  let database: DatabaseSync | undefined;
  let probe: StorageProbe | undefined;
  const server = createObservabilityServer({ appName: 'Do It For Me', dataDir: userData, openStore }, {
    role, store: { appVersion: version, capture: 'metadata', recordAiCost: true, localProductAnalytics, exactSecrets,
      onFailure: reportWriteFailure },
    warnings: { storage: { read: () => probe?.read() ?? [] } },
  });
  // Jini already counts page_view from page paints. Only add host actions here.
  const capture = async (name: 'app_started' | 'chat_turn_started' | 'scheduled_task_run') => {
    try {
      await server.recorder.productAnalytics?.capture({ name, userId: 'anonymous' });
    } catch (error) {
      server.recorder.countLost?.({ count: 1 });
      reportWriteFailure({ error });
    }
  };
  void capture('app_started');
  const jobSignals: ObservabilitySignalSink = {
    record(signal) {
      server.recorder.record(signal);
      // The scheduler reports both admission and completion for the same run.
      if (signal.kind === 'job_run' && signal.state === 'running') void capture('scheduled_task_run');
    },
  };
  const fatal = (error: Error) => server.fatal?.reportFatal({ error, crash: {
    kind: 'process_crash', crashId: randomUUID(), at: Date.now(), role, launchId: null,
    appVersion: version, reason: 'uncaught_exception', exitCode: null,
  } });
  return {
    server: { ...server, get recording() { return server.recording; }, reader: withJobReasons(server.reader, () => database, exactSecrets) }, jobSignals, onTurnStart: () => { void capture('chat_turn_started'); },
    startupSpanSink: createStartupStepRecorder({ port: server.recorder.observability, now: Date.now }),
    bindDatabase: (db: DatabaseSync, file: string) => {
      const native = nativeDatabase(db);
      database = native;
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
