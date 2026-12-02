import type { Command } from '@difm/commands';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import type { ExternalMcp } from '../external-mcp.ts';
import { command, type CommandCaller } from './service.ts';

import { names } from './aliases.ts';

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
  if (!grant || (grant === 'write' && !connection.session)) throw noGrant();
  const { session } = connection;
  if (session && !sessionIds.has(session)) sessionIds.set(session, ++sessionCount);
  return { grant, revision: JSON.stringify([session && sessionIds.get(session), grant, descriptor, mcp.credentialRef({ id })]) };
}

export function jsonResult(value: unknown): z.infer<ReturnType<typeof z.json>> {
  return JSON.parse(JSON.stringify(value ?? null));
}

export function legacyCommand(registration: ToolRegistration, mcp: ExternalMcp, hasPhoneReview: (caller: CommandCaller) => boolean): Command<CommandCaller> | undefined {
  const { descriptor, policy, handler } = registration;
  const known = names[descriptor.id];
  if (!known) return undefined;
  const [id, explicitRisk] = known;
  const inputSchema = z.record(z.string(), z.unknown()).parse(descriptor.inputSchema);
  const external = id === 'integration.call';
  const definition = command({
    id, description: descriptor.description ?? id, inputSchema,
    input: z.json(), output: z.json(), risk: explicitRisk ?? (descriptor.readOnly ? 'read' : 'local-reversible'),
    ...(external ? {
      riskFor: (input: unknown, caller: CommandCaller) => {
        if (target(mcp, input).grant === 'read') return 'read';
        // The phone workflow binds its own approval to the original pairing and tool arguments.
        return hasPhoneReview(caller) ? 'local-reversible' : 'external';
      },
      revision: (input: unknown) => target(mcp, input).revision,
    } : {}),
    apply: async (input, { tool }) => {
      if (!tool) throw new Error('This command requires a chat run.');
      const context = { ...tool.context, input };
      const decision = policy.authorize({ ...context, tool: descriptor });
      if ((typeof decision === 'string' ? decision : await decision) !== 'allow') throw new Error('Command access denied.');
      context.signal.throwIfAborted();
      return jsonResult(await handler(context, tool.options));
    },
  });
  if (!external) return definition;
  return { ...definition, prepare: (input, caller) => {
    const prepared = definition.prepare(input, caller);
    const expected = prepared.revision();
    return { ...prepared, apply: () => {
      if (prepared.revision() !== expected) throw new Error('The external connection or grant changed.');
      return prepared.apply();
    } };
  } };
}
