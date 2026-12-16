import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PhoneScope } from '@difm/contracts';
import type { ToolExecutionContext } from '@jini-ai/core';
import { bindScopedControls } from '../../adapters/plugins/scoped-controls.ts';
import type { PluginControlStore } from '../../adapters/plugins/control-store.ts';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import type { LocalPluginMcp } from '../../adapters/plugins/local-mcp.ts';
import type { PluginSecretRefs, VaultCredentialUse, VaultScopedWrites } from '../../core/ports.ts';
import { registerPluginInvocationCommands } from './invoke.ts';
import type { CommandCaller } from '../commands.ts';

const plugin = {
  id: 'home', name: 'Home', bundled: true, enabled: true, root: '/plugins/home',
  contributions: { scopedControls: { server: 'home', inventoryTool: 'inventory', reviewTool: 'review', tools: { light: 'light' } } },
  mcpServers: [{ name: 'home', localEntry: 'index.js' }],
};

type Definition = { prepare: (input: unknown, caller: CommandCaller) => { apply: () => Promise<unknown> } };

function harness(phone?: Partial<Pick<PhoneScope, 'confirm'>>) {
  const definitions = new Map<string, Definition>();
  const desktop: unknown[] = [];
  const store = {
    get: () => ({ connectionId: 'connection-1', endpoint: 'https://home.example', revision: 1 }),
    granted: () => true, approved: () => false, approve: () => {},
  } as unknown as PluginControlStore;
  const packages = { get: () => plugin, listRecords: () => [plugin], report: () => {} } as unknown as PluginPackages;
  const secrets = { resolve: async () => 'token' } as unknown as VaultScopedWrites;
  const call = (async ({ tool }: { tool: string }) => tool === 'review'
    ? { resource: { kind: 'resource', id: 'light-1', label: 'Desk light' }, destination: 'home-1', fingerprint: 'a'.repeat(64) }
    : { status: 'applied' }) as unknown as LocalPluginMcp;
  const confirm = ({ label }: { label: string }) => async ({ request }: { request: { remoteName: string; arguments: unknown } }) => {
    desktop.push({ label, ...request });
    return { confirmed: true };
  };
  const scoped = bindScopedControls({ store, packages, secrets, call, confirm });
  registerPluginInvocationCommands({
    packages, call, scoped,
    credentials: { pluginRefs: { get: () => undefined } as unknown as PluginSecretRefs, secrets: { resolve: async () => undefined } as unknown as VaultCredentialUse },
    registry: { register: (definition) => { definitions.set(definition.info.id, definition as unknown as Definition); } },
    canWrite: () => true,
  });
  const controller = new AbortController();
  const context = { executionId: 'execution-1', principal: { id: 'desktop-operator' }, run: { id: 'run-1' }, input: {}, signal: controller.signal } as unknown as ToolExecutionContext;
  const caller = {
    actor: 'agent', origin: 'ai-run', scope: 'run-1', turn: 'run-1', signal: controller.signal,
    chatScope: { libraryChatId: 'chat-1', ...(phone && { phone }) }, tool: { context },
  } as CommandCaller;
  return { control: definitions.get('plugin.control')!, caller, desktop };
}

const request = { id: 'home', tool: 'light', arguments: { on: true } };

test('a phone run sends the plugin control review to the handset', async () => {
  const reviews: unknown[] = [];
  const phone = { confirm: async (input: unknown) => { reviews.push(input); return { confirmed: true } as const; } };
  const { control, caller, desktop } = harness(phone);
  await control.prepare(request, caller).apply();
  assert.equal(desktop.length, 0);
  const [review] = reviews as { context: { signal: AbortSignal }; request: unknown }[];
  assert.ok(review!.context.signal instanceof AbortSignal);
  assert.deepEqual(review!.request, {
    connectionLabel: 'Home', remoteName: 'light', destructive: false,
    arguments: { target: 'Desk light', destination: 'home-1', arguments: { on: true } },
  });
});

test('a desktop run keeps the desktop review', async () => {
  const { control, caller, desktop } = harness();
  await control.prepare(request, caller).apply();
  assert.deepEqual(desktop, [{ label: 'Home', remoteName: 'light',
    arguments: { target: 'Desk light', destination: 'home-1', arguments: { on: true } } }]);
});
