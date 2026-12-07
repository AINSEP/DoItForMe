import { viewFailureCopy, type ViewFailure, type ViewConnector } from '@difm/views-design';
import type { ViewDraft } from '@difm/contracts';
import { mcpLimits } from '../../external-mcp-connection.ts';
import type { ExternalMcp } from '../../external-mcp.ts';
import { taskReadAllowed } from '../../task-runner-external.ts';

type Args = ViewDraft['params'];

export function grantedRead(mcp: ExternalMcp, { id, tool }: ViewConnector) {
  const connection = mcp.lookup({ id });
  const descriptor = connection?.tools.find(({ name }) => name === tool);
  if (!connection || !descriptor || !taskReadAllowed({ connection, tool: descriptor })) {
    throw new Error('Give this explicitly read-only MCP tool a read grant in Integrations.');
  }
  return { connection, descriptor };
}

export async function readViewConnector(mcp: ExternalMcp, source: ViewConnector, args: Args, signal: AbortSignal, report?: ViewFailure) {
  await mcp.refreshGrantedRead({ id: source.id, name: source.tool, explicit: true, signal });
  const { connection, descriptor } = grantedRead(mcp, source);
  const result = await connection.session.callTool({ name: source.tool, arguments: args }, { signal }).catch((error: unknown) => {
    report?.({ operation: 'views.connector.read', error });
    throw new Error(viewFailureCopy.connectorUnavailable, { cause: error });
  });
  if (result.isError) throw new Error('The MCP tool could not complete the read.');
  const current = mcp.lookup({ id: source.id });
  if (!current || current.session !== connection.session || current.grantFor(descriptor) !== 'read') {
    throw new Error('The MCP tool grant changed during refresh.');
  }
  const data = result.structuredContent ?? result.content;
  if (Buffer.byteLength(JSON.stringify(data)) > mcpLimits.maxResultBytes) throw new Error('The MCP result is too large.');
  return data;
}
