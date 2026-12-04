import type { Command, Inverse } from '@difm/commands';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import type { ActionRouter } from '../action-modes/router.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { command, type CommandCaller } from './service.ts';

import { names } from './aliases.ts';
export type LegacyInput = (schema: Record<string, unknown>) => z.ZodType;

const recordedInverses = new WeakMap<object, Inverse>();
const backgroundCommands = new Set([
  'integration.listTools', 'integration.call', 'web.fetch', 'weather.forecast',
  'messaging.send', 'messaging.receipt', 'schedule.list', 'schedule.propose', 'schedule.pause', 'library.link',
]);
const reversible = new Set([
  'view.update', 'page.update', 'page.rename',
  'doc.create', 'doc.rename', 'doc.duplicate', 'doc.trash', 'doc.insert', 'doc.replace_section', 'doc.rewrite_selection', 'doc.format',
  'sheet.create', 'sheet.rename', 'sheet.duplicate', 'sheet.trash', 'sheet.set_range', 'sheet.add_rows', 'sheet.add_sheet', 'sheet.add_chart', 'sheet.recalc', 'sheet.format',
]);

export function withCommandUndo<T extends object>(output: T, inverse: Inverse) {
  recordedInverses.set(output, inverse);
  return output;
}

const sessionIds = new WeakMap<object, number>();
let sessionCount = 0;
const externalInput = z.object({ id: z.string(), tool: z.string() });

function target(mcp: ExternalMcp, raw: unknown) {
  const { id, tool } = externalInput.parse(raw);
  const connection = mcp.catalog({ id });
  const noGrant = () => new ToolInputError({ message: 'This MCP tool has no current grant.' });
  if (!connection) throw noGrant();
  const descriptor = connection.tools.find(({ name }) => name === tool);
  if (!descriptor) throw noGrant();
  const grant = connection.grantFor(descriptor);
  if (!grant || (grant === 'write' && !connection.session && !connection.source.pluginId)) throw noGrant();
  const { session } = connection;
  if (session && !sessionIds.has(session)) sessionIds.set(session, ++sessionCount);
  return { grant, revision: JSON.stringify([session && sessionIds.get(session), grant, descriptor, mcp.credentialRef({ id })]) };
}

export function jsonResult(value: unknown): z.infer<ReturnType<typeof z.json>> {
  return JSON.parse(JSON.stringify(value ?? null));
}

function externalRisk(mcp: ExternalMcp) {
  return {
    riskFor: (input: unknown) => {
      if (target(mcp, input).grant === 'read') return 'read' as const;
      return 'external' as const;
    },
    revision: (input: unknown) => target(mcp, input).revision,
    approvalCopy: { title: 'Call an external integration', summary: 'Allow this integration to run the requested action.', actionVerb: 'Allow request' },
  };
}

export function legacyCommand(registration: ToolRegistration, mcp: ExternalMcp, legacyInput: LegacyInput, router?: ActionRouter): Command<CommandCaller> | undefined {
  const { descriptor, policy, handler } = registration;
  const known = names[descriptor.id];
  if (!known) return undefined;
  const [id, explicitRisk] = known;
  const inputSchema = z.record(z.string(), z.unknown()).parse(descriptor.inputSchema);
  const external = id === 'integration.call';
  const definition = command({
    id, description: descriptor.description ?? id, inputSchema, background: backgroundCommands.has(id),
    example: z.array(z.json()).optional().parse(inputSchema.examples)?.[0], input: legacyInput(inputSchema), output: z.json(), risk: explicitRisk ?? (descriptor.readOnly ? 'read' : 'local-reversible'),
    handlesApproval: id === 'messaging.send' ? true : undefined,
    ...(external ? externalRisk(mcp) : {}),
    apply: async (input, caller) => {
      if (!external || !router) return jsonResult(await call(input, caller));
      const { id: connectionId } = externalInput.parse(input);
      const plugin = mcp.catalog({ id: connectionId })?.source.pluginId;
      return jsonResult(await router.perform({ mode: 'plugin', target: plugin ?? connectionId, operation: id, caller }, () => call(input, caller)));
    },
  });
  async function call(input: unknown, { tool }: CommandCaller) {
    if (!tool) throw new Error('This command requires a chat run.');
    const context = { ...tool.context, input };
    const decision = policy.authorize({ ...context, tool: descriptor });
    if ((typeof decision === 'string' ? decision : await decision) !== 'allow') throw new Error('Command access denied.');
    context.signal.throwIfAborted();
    return handler(context, tool.options);
  }
  if (reversible.has(id)) return {
    info: { ...definition.info, undoable: true },
    prepare: (input, caller) => {
      const prepared = definition.prepare(input, caller);
      return { ...prepared, apply: async () => {
        const value = await call(input, caller);
        const inverse = value && typeof value === 'object' ? recordedInverses.get(value) : undefined;
        return { output: jsonResult(value), inverse };
      } };
    },
  };
  if (!external) return definition;
  return { ...definition, prepare: (input, caller) => {
    const prepared = definition.prepare(input, caller);
    const expected = prepared.revision();
    const scope = caller.chatScope;
    const handlesApproval = scope?.phone || scope?.scheduled || scope?.channelMessage ? true : undefined;
    return { ...prepared, handlesApproval, apply: () => {
      if (prepared.revision() !== expected) throw new Error('The external connection or grant changed.');
      return prepared.apply();
    } };
  } };
}
