import { mcpLimits } from '@difm/extensions';
import { viewFailureCopy, type ViewFailure, type ViewConnector } from '@difm/views-design';
import type { ViewDraft } from '@difm/contracts';
import { type ExternalMcp } from './extensions-adapters.ts';
import { taskReadAllowed } from '../../task-runner-external.ts';

type Args = ViewDraft['params'];

export function readOnlyTool(mcp: ExternalMcp, { id, tool }: ViewConnector, args: Args = {}) {
  const connection = mcp.lookup({ id });
  const descriptor = connection?.tools.find(({ name }) => name === tool);
  // A view runs without a card, so it only ever calls a tool that reads with these arguments.
  if (!connection || !descriptor || !taskReadAllowed({ connection: { accessFor: (entry: typeof descriptor) => connection.accessFor(entry, args) }, tool: descriptor })) {
    throw new Error('A view can only use a connected, explicitly read-only MCP tool.');
  }
  return { connection, descriptor };
}

export async function readViewConnector(mcp: ExternalMcp, source: ViewConnector, args: Args, signal: AbortSignal, report?: ViewFailure) {
  await mcp.refreshTool({ id: source.id, name: source.tool, explicit: true, signal });
  const { connection, descriptor } = readOnlyTool(mcp, source, args);
  const result = await connection.session.callTool({ name: source.tool, arguments: args }, { signal }).catch((error: unknown) => {
    report?.({ operation: 'views.connector.read', error });
    throw new Error(viewFailureCopy.connectorUnavailable, { cause: error });
  });
  if (result.isError) throw new Error('The MCP tool could not complete the read.');
  const current = mcp.lookup({ id: source.id });
  if (!current || current.session !== connection.session || current.accessFor(descriptor, args) !== 'read') {
    throw new Error('The MCP tool changed during refresh.');
  }
  const data = result.structuredContent ?? result.content;
  if (Buffer.byteLength(JSON.stringify(data)) > mcpLimits.maxResultBytes) throw new Error('The MCP result is too large.');
  return data;
}
