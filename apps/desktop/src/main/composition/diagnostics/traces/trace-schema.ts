import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];
type Steps = Parameters<typeof migrate>[0]['steps'];

const checksum = 'c7202cb914a3c7fe284b1707b4f1a6331a21750c5c2c30926d17807257983249';

/** The ledgered steps of traces.db. The DDL lives inside so the storage guard reads it as ledgered; `seen` hands it to tests. */
function traceSteps(seen: (text: string) => void = () => undefined): Steps {
  const ddl = `CREATE TABLE IF NOT EXISTS trace_operations (
  span_id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, parent_span_id TEXT, name TEXT NOT NULL, at INTEGER NOT NULL,
  duration_ms REAL, outcome TEXT, failed INTEGER NOT NULL DEFAULT 0, actor TEXT, origin TEXT, turn TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS trace_operations_at ON trace_operations(at);
CREATE INDEX IF NOT EXISTS trace_operations_trace ON trace_operations(trace_id);
CREATE TABLE IF NOT EXISTS trace_errors (
  error_id TEXT PRIMARY KEY, at INTEGER NOT NULL, operation TEXT NOT NULL, trace_id TEXT, span_id TEXT,
  level TEXT, label TEXT, message TEXT NOT NULL, stack TEXT, synthetic INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX IF NOT EXISTS trace_errors_at ON trace_errors(at);
CREATE INDEX IF NOT EXISTS trace_errors_trace ON trace_errors(trace_id);
CREATE TABLE IF NOT EXISTS trace_db_queries (
  at INTEGER NOT NULL, trace_id TEXT, span_id TEXT, system TEXT NOT NULL, operation TEXT, table_name TEXT,
  duration_ms REAL NOT NULL, error TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS trace_db_queries_at ON trace_db_queries(at);
CREATE TABLE IF NOT EXISTS trace_outbound (
  at INTEGER NOT NULL, trace_id TEXT, span_id TEXT, method TEXT NOT NULL, target TEXT NOT NULL, status INTEGER,
  duration_ms REAL NOT NULL, error TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS trace_outbound_at ON trace_outbound(at);
CREATE TABLE IF NOT EXISTS trace_counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT;`;
  seen(ddl);
  return [
    { id: '0001_trace_store', checksum, up: async (target) => {
      if (sourceChecksum({ text: ddl }) !== checksum) throw new Error('Trace store migration checksum changed.');
      await executeDdl({ kernel: target, ddl });
    } },
  ];
}

export function traceDdl() {
  let text = '';
  traceSteps((seen) => { text = seen; });
  return text;
}

export function migrateTraces({ kernel }: { kernel: Kernel }) {
  return migrate({ kernel, ledgerTable: 'difm_trace_migrations', steps: [...traceSteps()] },
    { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
