import { ToolInputError } from '@jini-ai/core';

export type ObservedRead = {
  reserve: (input: { operation: string; target: string }) => string;
  finish: (input: { receiptId: string; outcome: 'succeeded' | 'failed' | 'unknown' }) => void;
};

export type TaskRead = (input: { runId: string }) => ObservedRead | undefined;
type ReadTool = { name: string; annotations?: { readOnlyHint?: boolean } };
type Grant<T> = { grantFor: (tool: T) => 'read' | 'write' | null };
type Connection<T, Input, Options, Result> = Grant<T> & {
  tools: readonly T[]; source: { id: string };
  session: { callTool: (input: Input, options?: Options) => Promise<Result> };
};

export function taskReadAllowed<T extends ReadTool>({ connection, tool }: { connection: Grant<T>; tool: T }) {
  return connection.grantFor(tool) === 'read' && tool.annotations?.readOnlyHint === true;
}

export async function callTaskExternalRead<T extends ReadTool, Input extends { name: string }, Options extends { signal?: AbortSignal }, Result extends { isError?: boolean }>({ connection, required, receipt }: {
  connection: Connection<T, Input, Options, Result>; required: Input; receipt: ObservedRead;
}, options?: Options) {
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
