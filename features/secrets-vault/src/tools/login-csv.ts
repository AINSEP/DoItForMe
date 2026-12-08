import { CsvError, parse } from 'csv-parse/sync';
import { loginDraft, type LoginDraft, type LoginPreview, type LoginSummary, type LoginWrite } from '@difm/contracts';
const invalidCsv = () => new Error('Choose a valid Chrome passwords CSV.');

const columns = ['name', 'url', 'username', 'password', 'note'] as const;
const key = ({ url, username }: Pick<LoginDraft, 'url' | 'username'>) => JSON.stringify([new URL(url).origin, username]);

function readCsv(csv: string): unknown[][] {
  try {
    return parse(csv, { bom: true, skip_empty_lines: true, relax_column_count: true, max_record_size: 64_000 }) as string[][];
  } catch (error) {
    // The parser error may include a credential cell. Do not return it with validation copy.
    if (error instanceof CsvError) throw invalidCsv();
    throw error;
  }
}

function selectColumns([header, ...rows]: unknown[][]) {
  if (!header) throw invalidCsv();
  const indexes = columns.map((name) => header.indexOf(name));
  if (indexes.slice(1, 4).includes(-1) || rows.length > 2000) throw invalidCsv();
  return rows.map((row) => indexes.map((index) => row[index] ?? ''));
}

function parseRow(row: unknown[]) {
  const [name, url, username, password, note] = row;
  const parsed = loginDraft.safeParse({ name, url, username, password, note, extraOrigins: [] });
  if (!parsed.success) return;
  const data = parsed.data;
  if ([name, url, username, note].some((value) => typeof value === 'string' && value.includes(data.password))) return;
  return data;
}

export function planLoginImport({ csv, rows, duplicates }: { csv: string; rows: LoginSummary[]; duplicates: 'skip' | 'replace' }, publicLoginText: (input: string) => string) {
  const existing = new Map<string, LoginSummary[]>();
  for (const row of rows) {
    const account = key(row);
    const matches = existing.get(account);
    if (matches) matches.push(row);
    else existing.set(account, [row]);
  }
  const changes = new Map<string, LoginWrite>();
  const preview: LoginPreview['rows'] = selectColumns(readCsv(csv)).map((cells, index) => {
    const line = index + 2;
    const data = parseRow(cells);
    if (!data) return { line, site: '', username: '', status: 'invalid' };
    const account = key(data);
    const matches = existing.get(account) ?? [];
    const duplicate = matches.length > 0 || changes.has(account);
    const canReplace = duplicates === 'replace' && matches.length <= 1;
    const row = matches[0];
    if (!duplicate || canReplace) changes.set(account, { ...data,
      ...(row ? { extraOrigins: row.extraOrigins, version: { id: row.id, expectedRevision: row.revision } } : {}) });
    return { line, site: publicLoginText(new URL(data.url).origin), username: publicLoginText(data.username), status: duplicate ? 'duplicate' : 'new' };
  });
  return { rows: preview, writes: [...changes.values()] };
}

export function exportLogins(entries: { summary: LoginSummary; password: string }[]) {
  const escape = (value: string) => '"' + value.replaceAll('"', '""') + '"';
  return [columns.join(','), ...entries.map(({ summary, password }) =>
    [summary.name || new URL(summary.url).host, summary.url, summary.username, password, summary.note].map(escape).join(','))].join('\r\n') + '\r\n';
}
