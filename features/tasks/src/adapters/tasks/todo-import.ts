import { createFileReader } from '@jini-ai/file-processor';
import { detectCsvDelimiter } from '@jini-ai/file-processor/csv-dialect';
import { todoTable } from '../../core/todo-import.ts';

export async function readTodoTable(text: string, actor?: 'user' | 'agent') {
  const bytes = new TextEncoder().encode(text);
  const delimiter = detectCsvDelimiter(text);
  // Size the reader to this source so its display defaults never truncate the import.
  const size = bytes.length + 1;
  const reader = createFileReader({ roots: {} }, {
    cellMode: 'raw', csv: { blankRecords: 'keep' },
    limits: { maxInputBytes: size, maxColumns: size, maxRows: size, maxOutputBytes: 8 * size + 1024 },
  });
  const attachments = { resolveAttachment: async () => ({ bytes, name: 'tasks.csv' }) };
  const rows: (readonly string[])[] = [];
  let cursor: string | undefined;
  for (;;) {
    const result = await reader.read({ attachmentId: 'tasks', delimiter, cursor }, { attachments });
    if (!result.ok) throw new Error(result.message);
    if (result.content.kind !== 'csv') throw new Error('Expected a CSV with a header row.');
    for (const row of result.content.rows) rows.push(row);
    cursor = result.content.nextCursor;
    if (!cursor) return todoTable(result.content.header, rows, { kind: 'chat', actor });
  }
}
