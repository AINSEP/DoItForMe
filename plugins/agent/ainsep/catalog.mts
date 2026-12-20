import type { createToolRegistry, createToolRegistrationScope, ToolInputError } from '@jini-ai/core';
import type { createToolExecutor } from '@jini-ai/daemon';
import type { buildFederatedMcpRegistrations, defaultFederationMessages, FederationDeps, McpSessionPort, RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { browserAccessPolicy } from './browser-access.mjs';
import { serverName } from './companion.mjs';

const reads = new Set([
  'list_connected_browsers', 'browser_list_tabs', 'browser_snapshot', 'browser_read_page', 'browser_page_text',
  'browser_find', 'browser_element', 'browser_extract', 'browser_screenshot', 'browser_wait', 'browser_verify',
]);
const sessionTools = new Set(['select_browser', 'switch_browser', 'browser_request_tab', 'browser_release_tab',
  'browser_handoff', 'browser_navigate', 'browser_open', 'browser_scroll']);

type Ports = {
  session: McpSessionPort; runId: string; isEnabled: () => boolean; maySend: (input: unknown) => boolean;
  jini: { createToolRegistry: typeof createToolRegistry; createToolRegistrationScope: typeof createToolRegistrationScope;
    createToolExecutor: typeof createToolExecutor; buildFederatedMcpRegistrations: typeof buildFederatedMcpRegistrations;
    defaultFederationMessages: typeof defaultFederationMessages; ToolInputError: typeof ToolInputError };
  catalogBudget: {
    assertMcpCatalogBudget: (tools: readonly RemoteToolDescriptor[], limit: number) => void;
    assertMcpCatalogBytes: (value: unknown) => void;
    uniqueMcpCatalogTools: (tools: readonly RemoteToolDescriptor[]) => RemoteToolDescriptor[];
  };
  access?: Parameters<typeof browserAccessPolicy>[0];
  confirmCall: (profile: () => string | undefined, allows: (name: string, args: unknown) => boolean) => NonNullable<FederationDeps['confirmCall']>;
  limits: { connectTimeoutMs: number; callTimeoutMs: number; maxTools: number; maxResultBytes: number };
};

export async function prepareBrowserCatalog({ session, runId, isEnabled, maySend, confirmCall, limits, jini, access, catalogBudget }: Ports) {
  const { buildFederatedMcpRegistrations, defaultFederationMessages, createToolRegistry, createToolRegistrationScope, createToolExecutor, ToolInputError } = jini;
  const policy = browserAccessPolicy(access);
  // Keep known actions addressable so a denied call gets a typed reason before
  // confirmation, rather than a misleading unknown-tool error.
  const catalog = access === 'read-only' ? browserAccessPolicy('full') : policy;
  const advertised = await session.listTools();
  catalogBudget.assertMcpCatalogBudget(advertised, limits.maxTools);
  const tools = catalogBudget.uniqueMcpCatalogTools(advertised).filter(({ name }) => catalog.visible(name));
  if (!access) {
    const status = await session.callTool({ name: 'list_connected_browsers', arguments: {} }, { signal: AbortSignal.timeout(3_000) }).catch((error: unknown) => ({ isError: true as const, error }));
    if (status && !status.isError) policy.succeeded('list_connected_browsers', {}, status.structuredContent);
  }
  const names = tools.map(({ name }) => name);
  const assertEnabled = () => {
    if (!isEnabled()) throw new ToolInputError({ message: 'AINSEP access was turned off.' });
  };
  const { registrations } = buildFederatedMcpRegistrations({
    session: { ...session, callTool: async (input, options) => {
      assertEnabled();
      if (!maySend(input.arguments)) throw new ToolInputError({ message: 'Enter credentials and other secrets directly in the browser.' });
      if (!policy.allows(input.name, input.arguments)) throw new ToolInputError({ message: 'This action is outside the browser access approved for this run.' });
      const result = await session.callTool(input, options);
      if (!result.isError) policy.succeeded(input.name, input.arguments, result.structuredContent);
      return result;
    } },
    tools, nativeToolIds: new Set(),
    config: { ...limits, connectionId: serverName, label: 'AINSEP', provisionedByPluginId: 'ainsep',
      allowedToolNames: names, writeAllowedToolNames: names, readOnlyRemoteNames: reads },
    deps: { messages: defaultFederationMessages, errorCode: 'AINSEP_REFUSED', assertConnectionUsable: assertEnabled,
      permissionGate: ({ context }) => {
        if (context.run.id !== runId || context.principal.id !== 'desktop-operator') {
          throw new ToolInputError({ message: 'This run cannot use the AINSEP session.' });
        }
      },
      // A remote schema or a predicted harmless click is not permission to submit a change.
      hostConfirmation: ({ remoteName, arguments: args }) => {
        if (!policy.allows(remoteName, args)) {
          throw new ToolInputError({ message: access === 'read-only'
            ? 'Read-only browser access permits only opening, reading and closing this run’s own tabs and listing tabs.'
            : 'Use a fresh snapshot reference in this run’s own tab. Sign-in, passwords and payments require a human.' });
        }
        return reads.has(remoteName) || sessionTools.has(remoteName) ? 'none' : 'confirm';
      },
      confirmCall: confirmCall(policy.profile, policy.allows),
    },
  });
  const registry = createToolRegistry({});
  createToolRegistrationScope({ registry }).replace({ registrations });
  const descriptors = registry.list({});
  catalogBudget.assertMcpCatalogBytes(descriptors);
  return { descriptors, executor: createToolExecutor({ registry }) };
}
