import { createRegistryClient } from '@jini-ai/connectors/catalog';
import { CommandRefusal } from '@difm/commands';
import type { ConnectorMatch, ConnectorSearchResult, connectorSearchInput } from '@difm/contracts';
import type { z } from 'zod';
import { connectorEntries } from '../core/connector-entries.ts';
import { readConnectorDirectory } from '../core/connector-directory.ts';

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Listing = Awaited<ReturnType<ReturnType<typeof createRegistryClient>['list']>>['listings'][number];

/** Only an HTTPS remote server can be added by address; local packages are left out. */
function addable(listings: readonly Listing[]): ConnectorMatch[] {
  return listings.flatMap((found) => found.transport === 'remote' && found.remoteUrl?.startsWith('https:')
    ? [{ ...found, transport: 'remote' as const, remoteUrl: found.remoteUrl, source: 'registry' as const }] : []);
}

/** The two places a connector is found: our own list, and the public MCP registry. */
export function bindConnectorSearch({ fetch, entries = connectorEntries }: { fetch: Fetch; entries?: readonly unknown[] }) {
  const registry = createRegistryClient({ fetch: ({ url, signal }) => fetch(url, { redirect: 'error', ...(signal && { signal }) }) });
  return async ({ source, query, cursor }: z.infer<typeof connectorSearchInput>): Promise<ConnectorSearchResult> => {
    if (source === 'directory') return readConnectorDirectory({ entries, ...(query && { query }) });
    try {
      const page = await registry.list({ ...(query && { search: query }), ...(cursor && { cursor }), limit: 30 });
      return { listings: addable(page.listings), nextCursor: page.nextCursor, problems: [] };
    } catch (error) {
      throw new CommandRefusal('UNAVAILABLE', 'The public MCP registry could not be reached. Check your connection, then try again or paste the server address.', { cause: error });
    }
  };
}
