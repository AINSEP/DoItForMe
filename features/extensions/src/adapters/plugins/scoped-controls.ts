import { type ExtensionReporter } from '../../core/tool-failure.ts';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CommandRefusal } from '@difm/commands';
import { classifyToolCallApproval } from '@jini-ai/core';
import { extensionApprovalCards } from '../../core/approval-cards.ts';
import { controlInventory, controlReview, type PluginControlRequest } from '@difm/contracts';
import type { ConfirmExternal } from '../ports.ts';
import type { VaultScopedWrites } from '../ports.ts';
import type { PluginControlStore } from './control-store.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginRecord } from './registry.ts';

type Ports = { report?: ExtensionReporter; store: PluginControlStore; packages: PluginPackages; secrets: VaultScopedWrites; call: LocalPluginMcp };
type Connection = NonNullable<ReturnType<PluginControlStore['get']>>;
type Settings<T extends PluginControlRequest['type']> = Extract<PluginControlRequest, { type: T }>;
const unconfirmedOutcome = 'The plugin did not confirm the outcome. Check live state before trying again.';
type Args = Record<string, unknown>;
type Control = { id: string; tool: string; arguments: Args; canWrite: () => boolean; reviewEveryCall?: boolean };
type ApprovalContext = Parameters<ReturnType<ConfirmExternal>>[0]['context'];

function describe(plugin: PluginRecord) {
  const controls = plugin.contributions?.scopedControls;
  return plugin.bundled && controls && plugin.mcpServers.some(({ name, localEntry }) => name === controls.server && localEntry)
    ? controls : undefined;
}

function requireEnabled({ packages }: Ports, id: string) {
  const plugin = packages.get({ id });
  const controls = describe(plugin);
  if (!controls || !plugin.enabled) throw new Error('Enable the plugin to use its connection and controls.');
  return { plugin, controls };
}

function checkConnection({ store }: Ports, id: string, connectionId: string | null) {
  const current = store.get(id);
  if ((current?.connectionId ?? null) !== connectionId) throw new Error('The plugin connection changed. Reopen Settings.');
  return current;
}

function publicConnection({ connectionId, endpoint }: Connection) { return { connectionId, endpoint }; }

function bindConnectionSettings(ports: Ports, invalidate: (id: string) => void) {
  const { store, secrets } = ports;
  const connect = async ({ id, connectionId, endpoint, token }: Settings<'connect'>) => {
    const { plugin, controls } = requireEnabled(ports, id);
    const previous = checkConnection(ports, id, connectionId);
    const url = new URL(endpoint).href;
    const label = `${plugin.name.slice(0, 80)} token (${randomUUID().slice(0, 8)})`;
    await ports.call({ id, server: controls.server, tool: controls.inventoryTool, args: { offset: 0 }, credential: token, endpoint: url,
      signal: AbortSignal.timeout(30_000), expectedRoot: plugin.root }).then((result) => controlInventory.parse(result));
    const saved = await secrets.create({ label, value: token, replaces: previous && { id: previous.connectionId, expectedRevision: previous.revision }, attach: ({ id: fresh }) => {
      if (requireEnabled(ports, id).plugin.root !== plugin.root) throw new Error('The plugin changed. Reopen Settings.');
      checkConnection(ports, id, connectionId);
      store.replace(id, { connectionId: fresh, endpoint: url });
    } });
    invalidate(id);
    return { connectionId: saved, endpoint: url };
  };
  const disconnect = async ({ id, connectionId }: Settings<'disconnect'>) => {
    const current = checkConnection(ports, id, connectionId)!;
    if (!await secrets.delete({ id: connectionId, expectedRevision: current.revision })) throw new Error('The plugin connection changed. Reopen Settings.');
    invalidate(id);
  };
  return { connect, disconnect };
}

async function connectedSession(ports: Ports, id: string, connectionId?: string) {
  const { plugin, controls } = requireEnabled(ports, id);
  const saved = ports.store.get(id);
  if (!saved) throw new CommandRefusal('HUMAN_REQUIRED');
  if (connectionId && saved.connectionId !== connectionId) throw new Error('The plugin connection changed. Reopen Settings.');
  const assertCurrent = () => {
    const current = checkConnection(ports, id, saved.connectionId);
    if (current?.revision !== saved.revision || requireEnabled(ports, id).plugin.root !== plugin.root) {
      throw new Error('The plugin or its connection changed. Try again after reviewing Settings.');
    }
  };
  const credential = await ports.secrets.resolve({ id: saved.connectionId, expectedRevision: saved.revision }).catch((error: unknown) => { ports.report?.({ operation: 'extensions.scoped.resolve', error }); return undefined; });
  if (!credential) throw new Error('Could not unlock the plugin token.');
  assertCurrent();
  const call = (tool: string, args: Args, signal: AbortSignal, beforeCall = assertCurrent) => ports.call({
    id, server: controls.server, tool, args, signal, beforeCall, credential, endpoint: saved.endpoint, expectedRoot: plugin.root,
  });
  return { call, controls, saved, assertCurrent };
}

function assertGrant(store: PluginControlStore, connectionId: string, { resource, collection }: z.infer<typeof controlReview>) {
  if (store.granted(connectionId, resource) || (collection && store.granted(connectionId, collection))) return;
  throw new Error('This target has no control grant. Change its grant in the plugin Settings tab.');
}

function controlApproval(store: PluginControlStore, connectionId: string, input: Control, review: z.infer<typeof controlReview>) {
  const risk = classifyToolCallApproval({ toolName: input.tool, args: input.arguments, settings: extensionApprovalCards });
  if (risk.confirmation !== 'none') return 'each';
  // A script or scene can contain protected actions that the plugin cannot inspect.
  if (!review.askFirst) return 'none';
  if (input.reviewEveryCall) return 'each';
  return store.approved(connectionId, review.resource.id) ? 'none' : 'first';
}

function reviewControl(confirm: ConfirmExternal, context: ApprovalContext, {
  label, tool, args, firstUse, review: { resource, collection, destination },
}: { label: string; tool: string; args: Args; firstUse: boolean; review: z.infer<typeof controlReview> }) {
  const approve = confirm({ label, confirmation: firstUse ? 'Allow the first run of this target? It can do anything it was set up to do. Later runs will not ask.'
    : 'Apply this exact control request to the target?' });
  return approve({ context, request: { remoteName: tool, arguments: {
    target: resource.label, destination, ...(collection && { collection: collection.label }), ...(resource.detail && { note: resource.detail }), arguments: args,
  } } });
}

async function runScopedControl(ports: Ports, confirm: ConfirmExternal, input: Control, context: ApprovalContext) {
  const { id, tool, arguments: args, canWrite } = input;
  if (!canWrite()) return { status: 'unavailable', message: 'Plugin controls are unavailable in this run.' };
  const { call, controls, saved, assertCurrent } = await connectedSession(ports, id);
  if (!Object.hasOwn(controls.tools, tool)) throw new Error('This plugin control is unavailable.');
  const { signal } = context;
  const review = controlReview.parse(await call(controls.reviewTool, { tool, arguments: args }, signal));
  const { fingerprint } = review;
  const { store } = ports;
  const { connectionId } = saved;
  assertCurrent();
  assertGrant(store, connectionId, review);
  const approvalMode = controlApproval(store, connectionId, input, review);
  if (approvalMode !== 'none') {
    const approval = await reviewControl(confirm, context, {
      label: ports.packages.get({ id }).name, tool: controls.tools[tool]!, args, firstUse: approvalMode === 'first', review,
    });
    if (!approval.confirmed) return { status: 'declined' };
  }
  let dispatched = false;
  try {
    return await call(tool, { arguments: args, fingerprint }, signal, () => {
      signal.throwIfAborted();
      if (!canWrite()) throw new Error('Plugin controls are unavailable in this run.');
      assertCurrent();
      assertGrant(store, connectionId, review);
      if (approvalMode === 'first') store.approve(connectionId, review.resource.id);
      dispatched = true;
    });
  } catch (error) {
    if (!dispatched) throw error;
    ports.report?.({ operation: 'extensions.scoped.outcome', error });
    return { status: 'unknown', message: unconfirmedOutcome };
  }
}

export function bindScopedControls(ports: Ports & { confirm: ConfirmExternal }) {
  const active = new Map<string, AbortController>();
  const invalidate = (id: string) => { active.get(id)?.abort(); };
  const { store, packages } = ports;
  const { connect, disconnect } = bindConnectionSettings(ports, invalidate);
  const inventory = async ({ id, connectionId, offset }: Settings<'inventory'>) => {
    const { call, controls, assertCurrent } = await connectedSession(ports, id, connectionId);
    const { options, nextOffset } = controlInventory.parse(await call(controls.inventoryTool, { offset }, AbortSignal.timeout(30_000)));
    assertCurrent();
    return { options: options.map((scope) => ({ ...scope, granted: store.granted(connectionId, scope) })), nextOffset };
  };
  return {
    invalidate,
    pending: (id: string) => active.has(id),
    secretChanged: ({ id }: { id: string }) => { for (const plugin of store.users({ id })) invalidate(plugin.id); },
    settings: async (input: PluginControlRequest) => {
      if (!describe(packages.get(input))) throw new Error('This plugin has no control settings.');
      switch (input.type) {
        case 'get': { const current = store.get(input.id); return current ? publicConnection(current) : null; }
        case 'connect': return connect(input);
        case 'disconnect': return disconnect(input);
        case 'inventory': return inventory(input);
        case 'grant':
          requireEnabled(ports, input.id);
          checkConnection(ports, input.id, input.connectionId);
          store.grant(input.connectionId, input.scope, input.granted);
          if (!input.granted) invalidate(input.id);
      }
    },
    read: async (id: string, tool: string, args: Args, signal: AbortSignal) => {
      const { call, assertCurrent } = await connectedSession(ports, id);
      const result = await call(tool, args, signal);
      assertCurrent();
      return result;
    },
    control: async (input: Control, context: ApprovalContext) => {
      if (active.has(input.id)) throw new Error('A control request is already in progress for this plugin.');
      const controller = new AbortController();
      active.set(input.id, controller);
      const signal = AbortSignal.any([context.signal, controller.signal]);
      try { return await runScopedControl(ports, ports.confirm, input, { ...context, signal }); }
      finally { active.delete(input.id); }
    },
  };
}

export type ScopedControls = ReturnType<typeof bindScopedControls>;
