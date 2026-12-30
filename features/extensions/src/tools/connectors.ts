import { z } from 'zod';
import { connectorSearchInput, type ConnectorSearchResult } from '@difm/contracts';
import { command, jsonOutput, type DesktopRegistry } from './commands.ts';

const searchDescription = 'Find an outside service (connector) that can be added by its address.\nUse when: The user asks to connect a service such as an issue tracker or a notes workspace and you need its server address, or asks which connectors are available.\nDon\'t use when: The server is already listed by integration.list, or the user gave the address (call integration.add with it).\nArguments: source (required, "directory" for the app\'s own list or "registry" for the public MCP registry), query (optional words to match), cursor (optional, from nextCursor of a registry search).\nReturns: { listings: [{ title, description, publisher, remoteUrl, auth, verifiedPublisher }], nextCursor, problems }. To connect one, call integration.add with { transport: "http", url: remoteUrl, label: title }, then integration.signIn if its status is "sign-in-required".\nSide effects: None; a registry search sends the query to the public MCP registry.\nFails when: Throws CommandRefusal with code UNAVAILABLE if the registry cannot be reached.\nKeywords: find connector, service directory, mcp registry. Examples: "Connect my issue tracker"; "Is there a connector for our wiki?".';

export function bindConnectorCommands({ registry, search }: {
  registry: DesktopRegistry; search: (input: z.infer<typeof connectorSearchInput>) => Promise<ConnectorSearchResult>;
}) {
  registry.register(command({ output: jsonOutput, id: 'connector.search', description: searchDescription,
    input: connectorSearchInput, example: { source: 'directory' }, risk: 'read', apply: search }));
}
