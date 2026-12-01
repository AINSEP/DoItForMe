import { ToolInputError } from '@jini-ai/core';
import type { ExternalMcp } from './external-mcp.ts';

export type ObservedRead = {
  reserve: (input: { operation: string; target: string }) => string;
  finish: (input: { receiptId: string; outcome: 'succeeded' | 'failed' | 'unknown' }) => void;
};

export type TaskRead = (input: { runId: string }) => ObservedRead | undefined;
type Connection = NonNullable<ReturnType<ExternalMcp['lookup']>>;
type Call = Parameters<Connection['session']['callTool']>;

export function taskReadAllowed({ connection, tool }: { connection: Pick<Connection, 'grantFor'>; tool: Connection['tools'][number] }) {
  return connection.grantFor(tool) === 'read' && tool.annotations?.readOnlyHint === true;
}

export async function callTaskExternalRead({ connection, required, receipt }: {
  connection: Connection; required: Call[0]; receipt: ObservedRead;
}, options?: Call[1]) {
  const tool = connection.tools.find(({ name }) => name === required.name);
  if (!tool || !taskReadAllowed({ connection, tool })) {
    throw new ToolInputError({ message: 'Task runs require an explicitly read-only tool with a current read grant.' });
  }
  options?.signal?.throwIfAborted();
  const receiptId = receipt.reserve({ operation: tool.name, target: connection.source.id });
  const result = await connection.session.callTool(required, options).catch((error: unknown) => {
    receipt.finish({ receiptId, outcome: 'unknown' });
    throw error;
  });
  receipt.finish({ receiptId, outcome: result.isError ? 'failed' : 'succeeded' });
  return result;
}
