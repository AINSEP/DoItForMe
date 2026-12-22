import { mcpSourceInput, type ConnectorSearchResult, type McpSourceView } from '@difm/contracts';
import { listingFromUrl } from '@jini-ai/connectors/catalog';
import type { ConnectorCatalogPort, ConnectorInstaller, ConnectorListing, InstalledConnector } from '@jini-ai/connectors/ports';
import type { MarketplaceProps } from '@jini-ai/connectors/react';
import { failureText } from './failures.ts';
import type { IntegrationActions } from './ui-actions.ts';

/** Shows a message on the page; the package's own alerts hide what our store said. An empty string clears it. */
type Report = (message: string) => void;
/** Resolves true when the person agrees to move the server to Trash. */
type ConfirmRemove = (source: McpSourceView) => Promise<boolean>;
type Deps = { bridge: IntegrationActions; report: Report; confirmRemove: ConfirmRemove; ids: Map<string, string> };

const href = (url: string) => URL.canParse(url) ? new URL(url).href : url;
const statuses = { 'sign-in-required': 'needs_auth', disabled: 'disabled' } as const;
const connectorStatus = ({ status }: McpSourceView) => statuses[status as keyof typeof statuses] ?? 'connected';

/** Reads one page of the directory or the public registry and remembers which address each card stands for. */
async function search({ bridge, report, ids }: Deps, input: Parameters<IntegrationActions['runSearch']>[0]) {
  try {
    const { listings, nextCursor, problems }: ConnectorSearchResult = await bridge.runSearch(input);
    for (const { id, remoteUrl } of listings) if (input.source === 'directory' || !ids.has(href(remoteUrl))) ids.set(href(remoteUrl), id);
    report(problems.join(' '));
    return { listings: [...listings], nextCursor, dropped: 0, stale: false };
  } catch (error) {
    report(failureText(error));
    throw error;
  }
}

async function findSource(bridge: IntegrationActions, url: string) {
  return (await bridge.list()).find((source) => source.url !== undefined && href(source.url) === href(url));
}

/** The server our store holds for this address, added first when there is none. */
async function savedSource(bridge: IntegrationActions, { remoteUrl, title }: ConnectorListing) {
  if (!remoteUrl) throw new Error('This connector has no web address.');
  const saved = await findSource(bridge, remoteUrl);
  if (saved) return saved;
  await bridge.runAdd(mcpSourceInput.parse({ transport: 'http', url: remoteUrl, label: title.slice(0, 80) }));
  const added = await findSource(bridge, remoteUrl);
  if (!added) throw new Error('The connector was not saved.');
  return added;
}

/** A server that asks for sign-in gets the browser sign-in; if that fails it stays saved and can be tried again. */
async function signedIn({ bridge, report }: Deps, source: McpSourceView, url: string) {
  if (source.status !== 'sign-in-required') return source;
  try {
    await bridge.runSignIn({ id: source.id });
  } catch (error) {
    report(failureText(error));
    return source;
  }
  return await findSource(bridge, url) ?? source;
}

/** Only the catalog-size failure carries its own words; the other reasons are fixed codes. */
const offlineText = (failure: NonNullable<McpSourceView['failure']>) =>
  failure.reason === 'catalog-budget' ? failure.message : 'The connector was added but could not be reached.';

async function connect(deps: Deps, listing: ConnectorListing) {
  deps.report('');
  try {
    const source = await signedIn(deps, await savedSource(deps.bridge, listing), listing.remoteUrl ?? '');
    if (source.status === 'offline' && source.failure) deps.report(offlineText(source.failure));
    return { status: connectorStatus(source), serverId: source.id };
  } catch (error) {
    deps.report(failureText(error));
    throw error;
  }
}

function installedRow(ids: Deps['ids'], source: McpSourceView): InstalledConnector[] {
  if (source.url === undefined) return [];
  const listingId = ids.get(href(source.url));
  return [{ id: source.id, ...(listingId === undefined ? {} : { listingId }), title: source.label, transport: 'remote',
    url: href(source.url), auth: 'oauth', status: connectorStatus(source) }];
}

/** The card's Remove button asks first, like the same server's button on the External MCP tab. */
async function disconnect({ bridge, confirmRemove }: Deps, id: string) {
  const source = (await bridge.list()).find((row) => row.id === id);
  // A plugin's account is only signed out, which that tab does not ask about either.
  if (source && !source.pluginManaged && !await confirmRemove(source)) return;
  await bridge.runRemove({ id });
}

function bindInstaller(deps: Deps): ConnectorInstaller {
  let directory: Promise<unknown> | undefined;
  return {
    connect: async (request) => {
      if (!('listing' in request)) return connect(deps, listingFromUrl(request));
      if (request.listing.remoteUrl) deps.ids.set(href(request.listing.remoteUrl), request.listing.id);
      return connect(deps, request.listing);
    },
    list: async () => {
      // Without the directory a saved server cannot be matched to its card. A failure is shown by the search itself.
      directory ??= search(deps, { source: 'directory' });
      const [read] = await Promise.allSettled([directory]);
      if (read.status === 'rejected') directory = undefined;
      return (await deps.bridge.list()).flatMap((source) => installedRow(deps.ids, source));
    },
    disconnect: (id) => disconnect(deps, id),
  };
}

/** The connectors package's ports, bound to the MCP server store, sign-in and approvals this app already has. */
export function createConnectorPorts({ bridge, report, confirmRemove }: Pick<Deps, 'bridge' | 'report' | 'confirmRemove'>) {
  const deps: Deps = { bridge, report, confirmRemove, ids: new Map() };
  const catalog: ConnectorCatalogPort = {
    list: (input) => search(deps, { source: 'directory', ...(input?.query ? { query: input.query } : {}) }),
    find: async ({ id }) => (await search(deps, { source: 'directory' })).listings.find((listing) => listing.id === id),
  };
  const registry: NonNullable<MarketplaceProps['registry']> = {
    list: (input) => search(deps, { source: 'registry', ...(input?.search ? { query: input.search } : {}), ...(input?.cursor ? { cursor: input.cursor } : {}) }),
  };
  return { catalog, registry, installer: bindInstaller(deps) };
}
