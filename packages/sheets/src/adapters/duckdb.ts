import type { DuckDBAppender, DuckDBConnection, DuckDBDataChunk, DuckDBResult, DuckDBValue } from '@duckdb/node-api';
import { sheetLimits } from '../limits.js';
import type { SheetAnalysis, SheetResult, SheetTable, SheetValue } from '../ports.js';

const databaseOptions = {
  // Configure the empty temp directory before DuckDB disallows changes to filesystem settings.
  temp_directory: '', max_temp_directory_size: '0B', threads: '1', memory_limit: '128MB',
  max_execution_time: '4000', allow_unsigned_extensions: 'false', allow_persistent_secrets: 'false',
  autoinstall_known_extensions: 'false', autoload_known_extensions: 'false',
  enable_external_access: 'false', lock_configuration: 'true',
};
const deadlineMs = 5_000;
const allowed = /^\s*(?:SELECT|WITH|FROM|PIVOT|SUMMARIZE|VALUES)\b/iu;
type Query = Parameters<SheetAnalysis['query']>[0];

function quote({ name }: { name: string }) { return `"${name.replaceAll('"', '""')}"`; }

function append({ appender, table, signal }: { appender: DuckDBAppender; table: SheetTable; signal: AbortSignal }) {
  for (const row of table.rows) {
    signal.throwIfAborted();
    for (const cell of row) appender.appendValue(cell);
    appender.endRow();
  }
}

async function loadTable({ connection, table, signal }: Pick<Query, 'table' | 'signal'> & { connection: DuckDBConnection }) {
  const columns = table.columns.map(({ name, type }) => `${quote({ name })} ${type}`).join(', ');
  (await connection.run(`CREATE TABLE sheet (${columns})`)).closeSync();
  signal.throwIfAborted();
  const appender = await connection.createAppender('sheet');
  try { append({ appender, table, signal }); }
  finally { appender.closeSync(); }
}

function outputValue({ value }: { value: DuckDBValue }): SheetValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint' && Number.isSafeInteger(Number(value))) return Number(value);
  return String(value);
}

function boundedRow({ cells }: { cells: DuckDBValue[] }) {
  const row = cells.map((value) => outputValue({ value }));
  if (row.some((value) => typeof value === 'string' && value.length > sheetLimits.cellChars)) return;
  return row;
}

function appendResultChunk(chunk: DuckDBDataChunk, limit: number, result: { rows: SheetValue[][]; remaining: number }) {
  for (let n = 0; n < chunk.rowCount; n++) {
    if (result.rows.length === limit) return false;
    const row = boundedRow({ cells: chunk.getRowValues(n) });
    if (!row) return false;
    result.remaining -= Buffer.byteLength(JSON.stringify(row)) + 1;
    if (result.remaining < 0) return false;
    result.rows.push(row);
  }
  return true;
}

async function readRows({ stream, limit, signal }: Pick<Query, 'limit' | 'signal'> & { stream: DuckDBResult }): Promise<SheetResult> {
  const columns = stream.deduplicatedColumnNames();
  if (columns.length > sheetLimits.columns) throw new Error('Select up to 256 result columns.');
  let remaining = limit <= sheetLimits.queryRows ? 96_000 : 10_000_000;
  remaining -= Buffer.byteLength(JSON.stringify(columns));
  if (remaining < 0) throw new Error('Shorten the query’s column names.');
  const result = { rows: [] as SheetValue[][], remaining };
  for await (const chunk of stream) {
    signal.throwIfAborted();
    if (!appendResultChunk(chunk, limit, result)) return { columns, rows: result.rows, truncated: true };
  }
  return { columns, rows: result.rows, truncated: false };
}

async function select({ connection, sql, limit, signal, selectType }: Omit<Query, 'table'> & {
  connection: DuckDBConnection; selectType: number;
}) {
  const statements = await connection.extractStatements(sql);
  if (statements.count !== 1) throw new Error('Enter exactly one read-only SQL statement.');
  signal.throwIfAborted();
  const statement = await statements.prepare(0);
  try {
    if (statement.statementType !== selectType || statement.parameterCount) {
      throw new Error('Use a single SELECT, WITH, PIVOT, or SUMMARIZE query without parameters.');
    }
    signal.throwIfAborted();
    const stream = await statement.stream();
    try { return await readRows({ stream, limit, signal }); }
    finally { stream.closeSync(); }
  } finally {
    statement.destroySync();
  }
}

async function runQuery({ table, sql, limit, signal }: Query) {
  const { DuckDBInstance, StatementType } = (await import('@duckdb/node-api')).default;
  signal.throwIfAborted();
  const database = await DuckDBInstance.create(':memory:', databaseOptions);
  try {
    const connection = await database.connect();
    const interrupt = () => connection.interrupt();
    signal.addEventListener('abort', interrupt, { once: true });
    try {
      signal.throwIfAborted();
      await loadTable({ connection, table, signal });
      signal.throwIfAborted();
      return await select({ connection, sql, limit, signal, selectType: StatementType.SELECT });
    } finally {
      signal.removeEventListener('abort', interrupt);
      connection.closeSync();
    }
  } finally {
    database.closeSync();
  }
}

function raceSignal({ signal }: { signal: AbortSignal }) {
  let dispose = () => {};
  const promise = new Promise<never>((_resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    dispose = () => signal.removeEventListener('abort', abort);
    if (signal.aborted) abort();
  });
  return { promise, dispose };
}

export function createDuckDbAnalysis(_input: Record<string, never>): SheetAnalysis {
  let busy = false;
  return { query: async (input) => {
    if (!allowed.test(input.sql) || input.sql.length > sheetLimits.sqlChars) throw new Error('Enter one read-only SQL query.');
    input.signal.throwIfAborted();
    if (busy) throw new Error('Another spreadsheet query is still running.');
    busy = true;
    const deadline = AbortSignal.timeout(deadlineMs);
    const signal = AbortSignal.any([input.signal, deadline]);
    const stop = raceSignal({ signal });
    const operation = runQuery({ ...input, signal }).finally(() => { busy = false; });
    try {
      return await Promise.race([operation, stop.promise]);
    } catch (error) {
      if (deadline.aborted) throw new Error('Sheet query exceeded its five-second analysis limit.');
      throw error;
    } finally {
      stop.dispose();
    }
  } };
}
