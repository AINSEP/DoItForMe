import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { buildFederatedMcpRegistrations, defaultFederationMessages, federatedToolId } from '@jini-ai/mcp/federation';
import { z } from 'zod';
import { mcpGrantInput } from '../contracts/external-mcp.ts';
import { observeExternalRisk } from './command-activity.ts';
import { mcpLimits } from './external-mcp-connection.ts';
import { callWithCredential, type CredentialTools } from './external-mcp-elicitation.ts';
import type { ExternalMcp } from './external-mcp.ts';
import { callTaskExternalRead, taskReadAllowed, type ObservedRead, type TaskRead } from './task-runner-external.ts';

import type { PhoneScope } from './phone-chat.ts';

const listId = 'list_external_mcp_tools';
const callId = 'call_external_mcp_tool';

const callInput = mcpGrantInput.omit({ grant: true }).extend({ arguments: z.record(z.string(), z.unknown()) });
const policy: ToolRegistration['policy'] = {
  authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny',
};

export type ExternalWriteGate = (input: { runId: string }) => boolean;
type McpToolPorts = { mcp: ExternalMcp; externalWritesAllowed?: ExternalWriteGate; credentials?: CredentialTools; taskRead?: TaskRead;
  phoneScope?: (input: { runId: string }) => PhoneScope | undefined; backgroundScope?: ExternalWriteGate };
type Connection = NonNullable<ReturnType<ExternalMcp['lookup']>>;

function assertGrant({ mcp, connection, tool }: { mcp: ExternalMcp; connection: Connection; tool: string }) {
  const current = mcp.lookup({ id: connection.source.id });
  const advertised = current?.tools.find(({ name }) => name === tool);
  const original = connection.tools.find(({ name }) => name === tool);
  const grant = advertised && current?.grantFor(advertised);
  if (!original || !grant || grant !== connection.grantFor(original) || current?.session !== connection.session) {
    throw new ToolInputError({ message: 'This tool is unavailable or has no current grant. Check Integrations.' });
  }
}

function assertWriteAllowed({ connection, tool, externalWritesAllowed }: {
  connection: Connection; tool: string; externalWritesAllowed: () => boolean;
}) {
  const descriptor = connection.tools.find(({ name }) => name === tool);
  if (descriptor && connection.grantFor(descriptor) === 'write' && !externalWritesAllowed()) {
    throw new ToolInputError({ message: 'An enabled task plugin requires external tools to stay read-only.' });
  }
}

function approvalPolicy({ mcp, connection, phone, read, backgroundWrite }: {
  mcp: ExternalMcp; connection: Connection; phone?: PhoneScope; read: boolean; backgroundWrite: boolean;
}) {
  if (phone) return {
    hostConfirmation: () => read ? 'none' as const : 'confirm' as const,
    confirmCall: phone.confirm,
  };
  const policy = mcp.policy(connection.source);
  return backgroundWrite ? { ...policy, hostConfirmation: () => 'confirm' as const } : policy;
}

type ExternalToolCall = {
  mcp: ExternalMcp; externalWritesAllowed: () => boolean; input: z.infer<typeof callInput>;
  context: ToolExecutionContext; options?: ToolExecutionOptions; credentials?: CredentialTools; receipt?: ObservedRead; phone?: PhoneScope; background: boolean;
};

function bindExternalSession({ mcp, input, connection, externalWritesAllowed, context, options: executionOptions, credentials, receipt, phone, risk }: ExternalToolCall & {
  connection: Connection; risk: 'read' | 'write' | null | undefined;
}): Connection['session'] {
  const { id } = input;
  const credential = mcp.credentialRef({ id });
  const { session, tools, source, grantFor } = connection;
  return { ...session, listTools: () => session.listTools(), close: (options) => session.close(options),
    callTool: (required, options) => {
      const check = () => {
        phone?.check();
        context.signal.throwIfAborted();
        assertGrant({ mcp, connection, tool: required.name });
        assertWriteAllowed({ connection, tool: required.name, externalWritesAllowed });
        if (risk === 'write' && mcp.credentialRef({ id }) !== credential) {
          throw new ToolInputError({ message: 'The integration credential changed. Review a new request.' });
        }
      };
      if (receipt) { check(); return callTaskExternalRead({ connection, required, receipt }, options); }
      const descriptor = tools.find(({ name }) => name === required.name);
      const send = (call: typeof required) => {
        check();
        const signal = phone ? AbortSignal.any([phone.signal, context.signal]) : options?.signal;
        return session.callTool(call, { ...options, signal });
      };
      return callWithCredential({ call: required, source, schema: descriptor?.inputSchema,
        readOnly: Boolean(descriptor && grantFor(descriptor) === 'read'), credentials, mcp, context, options: executionOptions, check, send });
    },
  };
}

function externalTarget({ mcp, input, externalWritesAllowed, phone }: ExternalToolCall) {
  const { id, tool } = input;
  const connection = mcp.lookup({ id });
  if (!connection) throw new ToolInputError({ message: 'This MCP server is unavailable. Check Integrations.' });
  assertGrant({ mcp, connection, tool });
  const selected = connection.tools.find(({ name }) => name === tool);
  const risk = selected && connection.grantFor(selected);
  if (risk) observeExternalRisk(risk);
  assertWriteAllowed({ connection, tool, externalWritesAllowed });
  const read = Boolean(selected && taskReadAllowed({ connection, tool: selected }));
  if (phone && risk === 'read' && !read) {
    throw new ToolInputError({ message: 'Phone runs require an explicitly read-only tool with a read grant, or a write grant with per-action approval.' });
  }
  return { connection, risk, read };
}

function resolveExternalTool(ports: ExternalToolCall) {
  const { mcp, input: { id, tool }, credentials, phone, background } = ports;
  const { connection, risk, read } = externalTarget(ports);
  const { tools, source, grantFor } = connection;
  const config = { ...mcpLimits, connectionId: id, label: source.config.label,
    allowedToolNames: tools.filter((tool) => grantFor(tool)).map(({ name }) => name),
    writeAllowedToolNames: tools.filter((tool) => grantFor(tool) === 'write').map(({ name }) => name),
    readOnlyRemoteNames: new Set(tools.filter((tool) => grantFor(tool) === 'read').map(({ name }) => name)) };
  const { registrations } = buildFederatedMcpRegistrations({
    session: bindExternalSession({ ...ports, connection, risk, credentials: phone || background ? undefined : credentials }),
    tools, config, nativeToolIds: new Set(),
    deps: { ...approvalPolicy({ mcp, connection, phone, backgroundWrite: background && risk === 'write', read }), permissionGate: ({ context }) => {
      if (context.principal.id !== 'desktop-operator') throw new ToolInputError({ message: 'This run cannot use desktop MCP tools.' });
    }, messages: defaultFederationMessages, errorCode: 'EXTERNAL_MCP_REFUSED' },
  });
  const registration = registrations.find(({ descriptor }) => descriptor.id === federatedToolId({ connectionId: id, remoteName: tool }));
  if (!registration) throw new ToolInputError({ message: 'This MCP tool could not be admitted with its current grant.' });
  return registration;
}

export function buildExternalMcpTools({ mcp, externalWritesAllowed = () => true, credentials, taskRead, phoneScope, backgroundScope }: McpToolPorts): readonly ToolRegistration[] {
  return [{
    descriptor: { id: listId, description: 'List the external MCP tools the user has granted in Do It For Me.', readOnly: true,
      inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    policy,
    handler: async ({ run }) => {
      const phone = Boolean(phoneScope?.({ runId: run.id }));
      const observed = taskRead?.({ runId: run.id });
      return { sources: mcp.list().flatMap(({ label, id }) => {
        const connection = mcp.catalog({ id });
        if (!connection) return [];
        const writes = externalWritesAllowed({ runId: run.id });
        const tools = connection.tools.filter((tool) => {
          if (observed) return taskReadAllowed({ connection, tool });
          const grant = connection.grantFor(tool);
          return (grant === 'read' && (!phone || taskReadAllowed({ connection, tool }))) || (writes && (connection.status === 'ready' || Boolean(connection.source.pluginId)) && grant === 'write');
        })
          .map((tool) => ({ name: tool.name, description: tool.description,
            inputSchema: tool.inputSchema, grant: connection.grantFor(tool) }));
        return tools.length ? [{ id, label, status: connection.status, stale: connection.status !== 'ready', verifiedAt: connection.verifiedAt, tools }] : [];
      }) };
    },
  }, {
    descriptor: { id: callId, description: 'Call one granted external MCP tool. Use the server id, tool name and arguments from list_external_mcp_tools.',
      inputSchema: z.toJSONSchema(callInput) },
    policy,
    handler: async (context, options) => {
      const checked = callInput.safeParse(context.input);
      if (!checked.success) throw new ToolInputError({ message: 'Provide an MCP server id, tool name, and arguments object.' });
      const receipt = taskRead?.({ runId: context.run.id });
      const phone = phoneScope?.({ runId: context.run.id });
      const background = backgroundScope?.({ runId: context.run.id }) === true;
      await mcp.refreshGrantedRead({ id: checked.data.id, name: checked.data.tool, explicit: Boolean(receipt || phone), signal: context.signal });
      const registration = resolveExternalTool({ mcp, input: checked.data, context, options, credentials,
        externalWritesAllowed: () => externalWritesAllowed({ runId: context.run.id }), receipt, phone, background });
      return registration.handler({ ...context, input: checked.data.arguments }, options);
    },
  }];
}
