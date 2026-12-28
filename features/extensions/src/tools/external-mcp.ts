import { revisionBinding, CommandRefusal } from '@difm/commands';
import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import { buildFederatedMcpRegistrations, classifyPersonalToolCall, defaultFederationMessages, federatedToolId, type FederationDeps, type McpSessionPort, type RemoteToolResult } from '@jini-ai/mcp/federation';
import { z } from 'zod';
import { approvalRows, mcpGrantInput, type ApprovalSubject, type PhoneScope } from '@difm/contracts';
import { chatRun, command, jsonOutput, type CommandCaller } from './commands.ts';
import type { ActionRouter } from '../adapters/action-modes/router.ts';
import { mcpLimits } from '../core/mcp-limits.ts';
import type { ExternalMcp } from '../adapters/external-mcp.ts';
import { chooseFiles, confirmFiles, fileMetadata, filesPreview, type ChosenFiles, type PluginFiles } from './plugin-files.ts';

const callInput = mcpGrantInput.omit({ grant: true }).extend({ arguments: z.record(z.string(), z.unknown()) });
export type ExternalWriteGate = (input: { runId: string }) => boolean;
type McpToolPorts = { mcp: ExternalMcp; externalWritesAllowed?: ExternalWriteGate; credentialCall?: CredentialCall; taskRead?: TaskRead; host: ExternalToolHost;
  files?: PluginFiles;
  phoneScope?: (input: { runId: string }) => PhoneScope | undefined; backgroundScope?: ExternalWriteGate };
type Connection = NonNullable<ReturnType<ExternalMcp['lookup']>>;

type Call = Parameters<McpSessionPort['callTool']>;
type ObservedRead = {
  reserve(input: { operation: string; target: string }): string;
  finish(input: { receiptId: string; outcome: 'succeeded' | 'failed' | 'unknown' }): void;
};
type TaskRead = (input: { runId: string }) => ObservedRead | undefined;
type CredentialCall = (input: {
  call: Call[0]; source: Connection['source']; schema: unknown; readOnly: boolean;
  send(input: Call[0]): Promise<RemoteToolResult>; mcp: ExternalMcp; context: ToolExecutionContext;
  options?: ToolExecutionOptions; check(): void; checkTarget(): void;
}) => Promise<RemoteToolResult>;
type ExternalToolHost = {
  observeRisk(risk: 'read' | 'write'): void;
  taskReadAllowed(input: { connection: Pick<Connection, 'grantFor'>; tool: Connection['tools'][number] }): boolean;
  callTaskExternalRead(input: { connection: Connection; required: Call[0]; receipt: ObservedRead }, options?: Call[1]): Promise<RemoteToolResult>;
};

function assertGrant({ mcp, connection, tool }: { mcp: ExternalMcp; connection: Connection; tool: string }) {
  const current = mcp.lookup({ id: connection.source.id });
  const advertised = current?.tools.find(({ name }) => name === tool);
  const original = connection.tools.find(({ name }) => name === tool);
  const grant = advertised && current?.grantFor(advertised);
  if (!original || !grant || grant !== connection.grantFor(original) || current?.session !== connection.session) {
    throw new ToolInputError({ message: 'This tool is unavailable or has no current grant. Check Connectors.' });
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

function approvalPolicy({ mcp, connection, phone }: { mcp: ExternalMcp; connection: Connection; phone?: PhoneScope }): Pick<FederationDeps, 'hostConfirmation' | 'confirmCall'> {
  const policy = mcp.policy(connection.source);
  return { ...policy, confirmCall: phone?.confirm ?? policy?.confirmCall,
    hostConfirmation: ({ remoteName, arguments: args, declaredAnnotations }) =>
      classifyPersonalToolCall({ toolName: remoteName, args, annotations: declaredAnnotations }).confirmation };
}

type ExternalToolCall = {
  mcp: ExternalMcp; externalWritesAllowed: () => boolean; input: z.infer<typeof callInput>;
  context: ToolExecutionContext; options?: ToolExecutionOptions; credentialCall?: CredentialCall; host: ExternalToolHost; receipt?: ObservedRead; phone?: PhoneScope; background: boolean; chosen?: ChosenFiles; delegated: boolean;
};

function bindExternalSession({ mcp, input, connection, externalWritesAllowed, context, options: executionOptions, credentialCall, host, receipt, phone, chosen, risk }: ExternalToolCall & {
  connection: Connection; risk: 'read' | 'write' | null | undefined;
}): Connection['session'] {
  const { id } = input;
  const credential = mcp.credentialRef({ id });
  const { session, tools, source, grantFor } = connection;
  return { ...session, listTools: () => session.listTools(), close: (options) => session.close(options),
    callTool: (required, options) => {
      // Everything but the run's own liveness: a credential card can be answered after the run ended.
      const checkTarget = () => {
        phone?.check();
        assertGrant({ mcp, connection, tool: required.name });
        assertWriteAllowed({ connection, tool: required.name, externalWritesAllowed });
        if (risk === 'write' && mcp.credentialRef({ id }) !== credential) {
          throw new ToolInputError({ message: 'The integration credential changed. Review a new request.' });
        }
      };
      const check = () => {
        context.signal.throwIfAborted();
        checkTarget();
      };
      if (receipt) { check(); return host.callTaskExternalRead({ connection, required, receipt }, options); }
      const descriptor = tools.find(({ name }) => name === required.name);
      const send = async (call: typeof required) => {
        const metadata = chosen && await fileMetadata(chosen);
        check();
        const signal = phone ? AbortSignal.any([phone.signal, context.signal]) : options?.signal;
        return session.callTool({ ...call, ...metadata }, { ...options, signal });
      };
      return credentialCall ? credentialCall({ call: required, source, schema: descriptor?.inputSchema,
        readOnly: Boolean(descriptor && grantFor(descriptor) === 'read'), mcp, context, options: executionOptions, check, checkTarget, send }) : send(required);
    },
  };
}

function externalTarget({ mcp, input, externalWritesAllowed, phone, host }: ExternalToolCall) {
  const { id, tool } = input;
  const connection = mcp.lookup({ id });
  if (!connection) throw new ToolInputError({ message: 'This MCP server is unavailable. Check Connectors.' });
  assertGrant({ mcp, connection, tool });
  const selected = connection.tools.find(({ name }) => name === tool);
  const risk = selected && connection.grantFor(selected);
  if (risk) host.observeRisk(risk);
  assertWriteAllowed({ connection, tool, externalWritesAllowed });
  const read = Boolean(selected && host.taskReadAllowed({ connection, tool: selected }));
  if (phone && risk === 'read' && !read) {
    throw new ToolInputError({ message: 'Phone runs require an explicitly read-only tool with a read grant, or a write grant.' });
  }
  return { connection, risk, read };
}

/** External tools declare no content-only fields, so a schedule grant holds every argument fixed. */
function externalSubject({ mcp, input: { id, tool, arguments: args }, chosen }: ExternalToolCall, connection: Connection): ApprovalSubject {
  const descriptor = connection.tools.find(({ name }) => name === tool);
  const risk = classifyPersonalToolCall({ toolName: tool, args, annotations: descriptor?.annotations });
  return { toolId: 'integration.call', title: 'Call an external integration', spends: risk.spends || risk.unreadable,
    target: { server: id, tool, config: connection.source.config, arguments: args, files: chosen?.listed },
    revision: JSON.stringify([descriptor, descriptor && connection.grantFor(descriptor), mcp.credentialRef({ id })]),
    rows: [{ label: 'Integration', value: connection.source.config.label }, { label: 'Action', value: tool },
      ...approvalRows(args), ...(chosen?.listed ?? []).map((value) => ({ label: 'File', value }))] };
}

function withSubject(policy: ReturnType<typeof approvalPolicy>, approvalSubject: ApprovalSubject): ReturnType<typeof approvalPolicy> {
  const confirmCall = policy.confirmCall;
  return { ...policy, ...(confirmCall && { confirmCall: ({ context, request }) =>
    confirmCall({ context, request: Object.assign({ ...request }, { approvalSubject }) }) }) };
}

function resolveExternalTool(ports: ExternalToolCall) {
  const { mcp, input: { id, tool }, credentialCall, phone, background, chosen, delegated } = ports;
  const { connection, risk } = externalTarget(ports);
  const { tools, source, grantFor } = connection;
  const config = { ...mcpLimits, connectionId: id, label: source.config.label,
    allowedToolNames: tools.filter((tool) => grantFor(tool)).map(({ name }) => name),
    writeAllowedToolNames: tools.filter((tool) => grantFor(tool) === 'write').map(({ name }) => name),
    readOnlyRemoteNames: new Set(tools.filter((tool) => grantFor(tool) === 'read').map(({ name }) => name)) };
  const policy = withSubject(approvalPolicy({ mcp, connection, phone }), externalSubject(ports, connection));
  const { registrations } = buildFederatedMcpRegistrations({
    session: bindExternalSession({ ...ports, connection, risk, credentialCall: phone || background ? undefined : credentialCall }),
    tools, config, nativeToolIds: new Set(),
    deps: { ...(chosen ? confirmFiles(policy, { chosen, delegated }) : policy), permissionGate: ({ context }) => {
      if (context.principal.id !== 'desktop-operator') throw new ToolInputError({ message: 'This run cannot use desktop MCP tools.' });
    }, messages: defaultFederationMessages, errorCode: 'EXTERNAL_MCP_REFUSED' },
  });
  const registration = registrations.find(({ descriptor }) => descriptor.id === federatedToolId({ connectionId: id, remoteName: tool }));
  if (!registration) throw new ToolInputError({ message: 'This MCP tool could not be admitted with its current grant.' });
  return registration;
}

const sessionIds = new WeakMap<object, number>();
let sessionCount = 0;

function target(mcp: ExternalMcp, { id, tool }: z.output<typeof callInput>) {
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

function externalRisk(mcp: ExternalMcp) {
  return {
    riskFor: (input: z.output<typeof callInput>) => {
      if (target(mcp, input).grant === 'read') return 'read' as const;
      const connection = mcp.catalog({ id: input.id });
      const tool = connection?.tools.find(({ name }) => name === input.tool);
      if (connection?.source.managedStdio && input.arguments['files'] !== undefined) return 'external' as const;
      const { confirmation } = classifyPersonalToolCall({ toolName: input.tool, args: input.arguments, annotations: tool?.annotations });
      return confirmation === 'none' ? 'local-reversible' as const : 'external' as const;
    },
    approvalCopy: { title: 'Call an external integration', summary: 'Allow this integration to run the requested action.', actionVerb: 'Allow request' },
  };
}

function listCommand({ mcp }: McpToolPorts) {
  return command({
    id: 'integration.listTools', description: 'List advertised tools and input schemas from connected and saved external MCP integrations.\nUse when: Finding the exact server id, tool name, grant status ("read", "write", or null), and inputSchema before calling integration.call.\nDon\'t use when: Inspecting connection setup or offline failures — use integration.list instead; calling a remote tool — use integration.call instead.\nArguments: None (empty object {}).\nReturns: Object { sources: [{ id, label, status, stale, verifiedAt?, tools: [{ name, description, inputSchema, grant }] }] }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected arguments, or UNAVAILABLE if disabled.\nKeywords: list integration tools, external mcp schemas, advertised remote tools. Examples: "Which external integration tools can I call right now?"; "Show the arguments for my connected MCP tools".',
    input: z.strictObject({}), inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    risk: 'read', background: true, output: jsonOutput,
    apply: () => ({ sources: mcp.list().flatMap(({ label, id }) => {
      const connection = mcp.catalog({ id });
      if (!connection?.tools.length) return [];
      const tools = connection.tools.map((tool) => ({ name: tool.name, description: tool.description,
        inputSchema: tool.inputSchema, grant: connection.grantFor(tool) }));
      return [{ id, label, status: connection.status, stale: connection.status !== 'ready', verifiedAt: connection.verifiedAt, tools }];
    }) }),
  });
}

// These callers take per-action confirmation through the federated integration.
const delegatesApproval = ({ chatScope }: CommandCaller) => Boolean(chatScope?.phone || chatScope?.scheduled || chatScope?.channelMessage);

async function callIntegration({ mcp, externalWritesAllowed = () => true, taskRead, phoneScope, backgroundScope, credentialCall, host, files }: McpToolPorts,
  { input, caller, shown }: { input: z.output<typeof callInput>; caller: CommandCaller; shown?: ChosenFiles }) {
  const { context: source, options, signal, runId } = chatRun(caller);
  const context = { ...source, input };
  const receipt = taskRead?.({ runId });
  const phone = phoneScope?.({ runId });
  const background = backgroundScope?.({ runId }) === true;
  await mcp.refreshGrantedRead({ id: input.id, name: input.tool, explicit: Boolean(receipt || phone), signal });
  // What the card listed is what gets compared; a delegated run lists the files on its own card.
  const chosen = shown ?? await chooseFiles({ mcp, files, input, runId });
  const registration = resolveExternalTool({ mcp, input, context, options, credentialCall, host,
    externalWritesAllowed: () => externalWritesAllowed({ runId }), receipt, phone, background, chosen, delegated: delegatesApproval(caller) });
  return registration.handler({ ...context, input: input.arguments }, options);
}

function callCommand(ports: McpToolPorts & { router?: Pick<ActionRouter, 'perform'> }) {
  const { mcp, router } = ports;
  const id = 'integration.call';
  const shown = new WeakMap<object, ChosenFiles>();
  const definition = command({
    id, description: 'Invoke one granted tool on a connected external MCP integration.\nUse when: Executing a specific read or write tool exposed by an external MCP server after reading its server id, tool name, and inputSchema from integration.listTools.\nDon\'t use when: Listing available granted tools or schemas — use integration.listTools instead; managing integration permissions or connections — use integration.grant or integration.check instead.\nArguments: id (required server identifier from integration.listTools), tool (required remote tool name from integration.listTools), arguments (required object matching the remote tool’s inputSchema).\nReturns: Remote MCP tool result payload.\nSide effects: Read-granted tools run as read-only (refreshes granted read session if needed); write-granted tools may change external systems. Spending money, deleting, sending, and posting or publishing require owner approval.\nFails when: Throws ToolInputError if the server is unavailable, the tool has no current grant, external writes are disallowed by a task plugin, phone runs lack explicit read-only metadata, credential changed, or principal is unauthorized; CommandRefusal with code INPUT if arguments are invalid or connection/grant changed; CHANGED if approval state drifted; CommandApprovalError if declined/cancelled; EXTERNAL_MCP_REFUSED on federation refusal; BUSY while undoing; or UNAVAILABLE if disabled.\nKeywords: call integration tool, run external mcp, invoke connected service. Examples: "Call the list_issues tool on my GitHub integration"; "Run that connected MCP integration action".',
    input: callInput, inputSchema: z.toJSONSchema(callInput), output: jsonOutput, risk: 'external', background: true, ...externalRisk(mcp),
    approvalBinding: revisionBinding('1', id, callInput, (input) => target(mcp, input).revision),
    handlesApproval: delegatesApproval,
    approval: async (input, caller) => {
      const chosen = await chooseFiles({ mcp, files: ports.files, input, runId: chatRun(caller).runId });
      if (!chosen) return undefined;
      shown.set(input, chosen);
      return filesPreview(chosen);
    },
    apply: (input, caller) => {
      const call = () => callIntegration(ports, { input, caller, shown: shown.get(input) });
      if (!router) return call();
      const plugin = mcp.catalog({ id: input.id })?.source.pluginId;
      return router.perform({ mode: 'plugin', target: plugin ?? input.id, operation: id, caller }, call);
    },
  });
  return { ...definition, prepare: (input: unknown, caller: CommandCaller) => {
    const prepared = definition.prepare(input, caller);
    const request = callInput.parse(input);
    const expected = target(mcp, request).revision;
    return { ...prepared, apply: async (reviewedTargets?: Parameters<typeof prepared.apply>[0]) => {
      if (target(mcp, request).revision !== expected) throw new CommandRefusal('INPUT', 'The external connection or grant changed.');
      return prepared.apply(reviewedTargets);
    } };
  } };
}

export function buildExternalMcpTools(ports: McpToolPorts & { router?: Pick<ActionRouter, 'perform'> }) {
  return [listCommand(ports), callCommand(ports)];
}
