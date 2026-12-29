import { defineCommand, jsonOutput } from '@difm/commands';
import { chatRun, type CommandCaller } from '@difm/contracts';
import { createSqliteReadQuery, type SqliteReadableTable } from '@jini-ai/db/sql-query';
import { createSqliteReadQueryTools, SQLITE_READ_QUERY_CHAT_INSTRUCTIONS } from '@jini-ai/db/tools/sql-query';
import { z } from 'zod';

// Grant only task IDs, lifecycle metadata and dependency links. Task text and
// payloads can contain credentials, and new tables and columns need explicit review.
export const readableTaskMetadata = [
  { table: 'tasks', columns: ['id', 'status', 'created_at', 'updated_at'] },
  { table: 'task_dependencies', columns: ['task_id', 'dependency_id'] },
] as const satisfies readonly SqliteReadableTable[];

const command = defineCommand<CommandCaller>();
const discovery = 'Search stored task IDs, statuses, creation and update times, and dependency links. '
  + 'Stored rows can include tasks in Trash. Prefer app.search for plain lookups and task.list for live tasks.';
export const databaseSearchGuidance = discovery + ' ' + SQLITE_READ_QUERY_CHAT_INSTRUCTIONS;

export function databaseSearch(filePath: string) {
  // A Node runtime without SQLite authorizer support should fail only when SQL is used.
  let reader: ReturnType<typeof createSqliteReadQuery> | undefined;
  const openReader = () => reader ??= createSqliteReadQuery({ filePath, readable: readableTaskMetadata });
  const [list, query] = createSqliteReadQueryTools({
    list: (signal) => openReader().list(signal),
    query: (sql, signal) => openReader().query(sql, signal),
  });
  if (list?.descriptor.id !== 'sqlite_list_readable' || query?.descriptor.id !== 'sqlite_read_query') {
    throw new Error('Unexpected SQLite read tool registrations.');
  }
  return [
    command({
      id: 'sqlite_list_readable', risk: 'read', input: z.strictObject({}), output: jsonOutput, example: {},
      usageNotes: 'Call with an empty object to list the SQL projection before composing a SELECT.',
      description: list.descriptor.description + '\n' + discovery
        + '\nKeywords: SQLite readable schema, task metadata columns. Example requests: "List the task tables and columns available for SQLite queries".',
      apply: (input, caller) => {
        const { context, options } = chatRun(caller);
        return list.handler({ ...context, input }, options);
      },
    }),
    command({
      id: 'sqlite_read_query', risk: 'read', input: z.strictObject({ sql: z.string() }), output: jsonOutput,
      example: { sql: 'SELECT status, count(*) AS total FROM tasks GROUP BY status' },
      usageNotes: 'Use only the listed columns. Narrow the SELECT with WHERE and LIMIT, and report truncation.',
      description: query.descriptor.description + '\n' + discovery
        + '\nKeywords: SQLite SELECT, group task counts by status, query dependency links. Example requests: "Run a SQLite SELECT to count tasks by status".',
      apply: (input, caller) => {
        const { context, options } = chatRun(caller);
        return query.handler({ ...context, input }, options);
      },
    }),
  ];
}
