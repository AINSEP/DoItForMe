import { ToolInputError } from '@jini-ai/core';

export type ObservedRead = {
  reserve: (input: { operation: string; target: string; action?: string }) => string;
  finish: (input: { receiptId: string; outcome: 'succeeded' | 'failed' | 'unknown' }) => void;
};

export type TaskRead = (input: { runId: string }) => ObservedRead | undefined;
type ReadTool = { name: string; annotations?: { readOnlyHint?: boolean } };
type Access<T> = { accessFor: (tool: T) => 'read' | 'write' };
type Connection<T, Input, Options, Result> = {
  tools: readonly T[]; source: { id: string };
  session: { callTool: (input: Input, options?: Options) => Promise<Result> };
};

export function taskReadAllowed<T extends ReadTool>({ connection, tool }: { connection: Access<T>; tool: T }) {
  return connection.accessFor(tool) === 'read' && tool.annotations?.readOnlyHint === true;
}

/** A task run records every external call on its attempt before sending it, so a lost outcome stays visible. */
export async function callTaskExternal<T extends ReadTool, Input extends { name: string }, Options extends { signal?: AbortSignal }, Result extends { isError?: boolean }>({ connection, required, receipt, action }: {
  connection: Connection<T, Input, Options, Result>; required: Input; receipt: ObservedRead; action: string;
}, options?: Options) {
  options?.signal?.throwIfAborted();
  const receiptId = receipt.reserve({ operation: required.name, target: connection.source.id, action });
  const result = await connection.session.callTool(required, options).catch((error: unknown) => {
    receipt.finish({ receiptId, outcome: 'unknown' });
    throw error;
  });
  receipt.finish({ receiptId, outcome: result.isError ? 'failed' : 'succeeded' });
  return result;
}
