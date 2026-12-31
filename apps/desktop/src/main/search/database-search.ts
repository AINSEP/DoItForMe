import { defineCommand, jsonOutput } from '@difm/commands';
import { chatRun, redactData, type CommandCaller } from '@difm/contracts';
import { createSqliteReadQuery } from '@jini-ai/db/sql-query';
import { createSqliteReadQueryTools, SQLITE_READ_QUERY_CHAT_INSTRUCTIONS } from '@jini-ai/db/tools/sql-query';
import { z } from 'zod';
import { detailReader } from '../composition/bridges/chat-adapters.ts';
import { readableDatabase, type SearchDatabase } from './database-search-projection.ts';

const command = defineCommand<CommandCaller>();
const database = z.enum(['app', 'chats', 'details']).default('app')
  .describe('app for workspace records (default), chats for messages and phone runs, or details for notifications, plugins, usage and links.');
const discovery = 'Search task titles, fields, types, steps, events, drafts, and saved answers, plus notes, memories, calendar events, schedules, files, documents, slides, views, and other saved records. '
  + 'Search sent message_drafts in app. Select chats for messages and phone_runs (thread, title, received prompt and reply result). '
  + 'Select details for non-approval notifications, installed plugin names, chat token counts and cost, and task links without credentials. Stored rows may include items in Trash. Prefer app.search for plain lookups.';
export const databaseSearchGuidance = discovery + ' ' + SQLITE_READ_QUERY_CHAT_INSTRUCTIONS;

function databaseTools(paths: Record<SearchDatabase, string>, source: SearchDatabase | 'details') {
  // An older Node runtime can still start the app and use its other search commands.
  const openReader = () => source === 'details' ? detailReader(paths)
    : createSqliteReadQuery({ filePath: paths[source], readable: readableDatabase[source] });
  const [list, query] = createSqliteReadQueryTools({
    list: (signal) => openReader().list(signal),
    query: async (sql, signal) => redactData(await openReader().query(sql, signal)),
  });
  if (list?.descriptor.id !== 'sqlite_list_readable' || query?.descriptor.id !== 'sqlite_read_query') {
    throw new Error('Unexpected SQLite read tool registrations.');
  }
  return { list, query };
}

export function databaseSearch(paths: Record<SearchDatabase, string>) {
  const tools = { app: databaseTools(paths, 'app'), chats: databaseTools(paths, 'chats'), details: databaseTools(paths, 'details') };
  return [
    command({
      id: 'sqlite_list_readable', risk: 'read', input: z.strictObject({ database }), output: jsonOutput, example: {},
      usageNotes: 'List the SQL projection for app, chats or details before composing a SELECT.',
      description: 'List the tables and columns available to read in the selected SQLite database.\n'
        + 'Use when: finding which saved records and fields SQL can search before calling sqlite_read_query.\n'
        + 'Arguments: optional database (app by default, chats or details).\n'
        + 'Returns: tables and their readable columns. Side effects: none.\n'
        + 'Fails when: the selected database cannot be opened, the call times out, or the run is cancelled.\n' + discovery
        + '\nKeywords: SQLite readable schema, SQL table columns. Example requests: "List the task tables and columns available for SQLite queries".',
      apply: ({ database }, caller) => {
        const { context, options } = chatRun(caller);
        return tools[database].list.handler({ ...context, input: {} }, options);
      },
    }),
    command({
      id: 'sqlite_read_query', risk: 'read', input: z.strictObject({ database, sql: z.string() }), output: jsonOutput,
      example: { sql: "SELECT id, title FROM tasks WHERE title LIKE '%invoice%'" },
      usageNotes: 'Use explicit columns from sqlite_list_readable for the selected database. Narrow results with WHERE and LIMIT, and report truncation.',
      description: 'Run one read-only SQLite SELECT on a listed database.\n'
        + 'Use when: combining filters, joining records within one database, or calculating counts.\n'
        + 'Arguments: sql (one SELECT), and optional database (app by default, chats or details).\n'
        + 'Returns: column names, rows, and whether the result reached the row or byte limit. Side effects: none.\n'
        + 'Fails when: SQL uses an unlisted table or column, a view, a pragma, or a disallowed function, or the query times out.\n' + discovery
        + '\nKeywords: SQLite SELECT, SQL task title filter, group task counts by status. Example requests: "Run a SQLite SELECT to find tasks with invoice in the title".',
      apply: ({ database, sql }, caller) => {
        const { context, options } = chatRun(caller);
        return tools[database].query.handler({ ...context, input: { sql } }, options);
      },
    }),
  ];
}
