import { mcpLimits } from '@difm/extensions';
import { createToolRegistry, createToolRegistrationScope, ToolInputError } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import { buildFederatedMcpRegistrations, defaultFederationMessages, type McpSessionPort } from '@jini-ai/mcp/federation';
import { redactData, type BrowserAccess } from '@difm/contracts';
import { bindMcpConnection } from '../composition/bridges/extensions-adapters.ts';

export type ScopeChrome = (session: McpSessionPort, access: BrowserAccess, refuse: () => Error) => McpSessionPort;

export async function chromeCatalog(session: McpSessionPort, runId: string, enabled: () => boolean) {
  const tools = await session.listTools();
  const names = tools.map(({ name }) => name);
  const { registrations } = buildFederatedMcpRegistrations({
    session, tools, nativeToolIds: new Set(),
    config: { ...mcpLimits, connectionId: 'scheduled-chrome', label: 'Claude in Chrome', provisionedByPluginId: 'browser-tab',
      allowedToolNames: names, writeAllowedToolNames: names, readOnlyRemoteNames: new Set(['read_page', 'get_page_text']) },
    deps: { messages: defaultFederationMessages, errorCode: 'CHROME_REFUSED',
      permissionGate: ({ context }) => {
        if (context.run.id !== runId || context.principal.id !== 'desktop-operator' || !enabled()) {
          throw new ToolInputError({ message: 'This run cannot use Claude in Chrome.' });
        }
        if (JSON.stringify(redactData(context.input)) !== JSON.stringify(context.input)) {
          throw new ToolInputError({ message: 'Enter credentials and other secrets directly in the browser.' });
        }
      },
      // The scoped session checks every call, including calls advertised as reads.
      confirmCall: async () => ({ confirmed: true }),
    },
  });
  const registry = createToolRegistry({});
  createToolRegistrationScope({ registry }).replace({ registrations });
  return { descriptors: registry.list({}), executor: createToolExecutor({ registry }), release: () => session.close({}) };
}

export async function prepareChrome({ command, chromeArgs, appVersion, scopeChrome, access, runId, enabled, signal }: {
  command: string; chromeArgs: string[]; appVersion: string; scopeChrome: ScopeChrome; access: BrowserAccess; runId: string; enabled: () => boolean; signal?: AbortSignal;
}) {
  if (access === 'none' || !enabled()) return;
  const connect = bindMcpConnection({ appVersion });
  const raw = await connect({ id: 'scheduled-chrome', config: { transport: 'stdio', command, args: chromeArgs, label: 'Claude in Chrome' } });
  const session = scopeChrome(raw, access, () => new ToolInputError({ message: access === 'read-only'
    ? 'Read-only browser access requires a new tab and permits only page reads and closing your own tabs.'
    : 'Use a fresh reference in your own tab. Sign-in, passwords and payments require a human.' }));
  try {
    const timeout = AbortSignal.timeout(5000);
    const result = await session.callTool({ name: 'tabs_context_mcp', arguments: { createIfEmpty: false } },
      { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (result.isError) throw new Error('Claude in Chrome is disconnected.');
    const catalog = await chromeCatalog(session, runId, enabled);
    const available = new Set(catalog.descriptors.map(({ id }) => id));
    const required = ['tabs_create_mcp', 'tabs_close_mcp', 'navigate', 'read_page'];
    if (!required.every((name) => available.has('mcp__scheduled-chrome__' + name))) {
      throw new Error('Claude in Chrome lacks required tab tools.');
    }
    return catalog;
  } catch (error) {
    await session.close({});
    throw error;
  }
}
